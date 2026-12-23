import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { ChainPayment } from "@/lib/chain/horizon";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { memoFor } from "@/lib/intents/codes";
import {
  checkIntents,
  createIntent,
  effectiveStatus,
  INTENT_TTL_MS,
  LATE_PAYMENT_GRACE_MS,
  recentTrades,
  settleIntent,
  watchableIntents,
} from "@/lib/intents/service";
import { checkForScam } from "@/lib/shield/service";
import { openDispute, rateTrade, respondToDispute, tradeDetail } from "@/lib/trades/service";
import { findUserByUsername, publicTrust, recomputeTrust } from "@/lib/trust/service";

let db: Db;
let seller: User;
let buyer: User;
const NOW = new Date("2026-12-24T10:00:00Z");
let tx = 0;

async function addUser(username: string, over: Partial<User> = {}): Promise<User> {
  const [user] = await db
    .insert(schema.users)
    .values({
      piUid: `uid-${username}`,
      username,
      walletAddress: `G${username.toUpperCase()}`,
      verifiedAt: NOW,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      ...over,
    })
    .returning();
  return user;
}

const payment = (over: Partial<ChainPayment>): ChainPayment => ({
  id: `op${++tx}`,
  txHash: `hash${tx}`,
  from: "GBUYER",
  to: "GSELLER",
  amount: "10.0000000",
  memo: null,
  ledger: 1,
  createdAt: new Date(NOW.getTime() + 30_000),
  ...over,
});

beforeAll(async () => {
  db = await createPgliteDb();
});

beforeEach(async () => {
  await db.execute(sql`truncate table users, intents, scam_checks cascade`);
  seller = await addUser("seller");
  buyer = await addUser("buyer");
});

describe("settlement", () => {
  it("turns a matching chain payment into a trade, a score and two notifications", async () => {
    const intent = await createIntent(db, seller, { amount: "10", item: " Shoes " }, NOW);
    const result = await checkIntents(db, [intent], async () => [
      payment({ memo: memoFor(intent.shortCode) }),
    ]);
    expect(result.settled).toHaveLength(1);
    expect(result.settled[0]).toMatchObject({ buyerId: buyer.id, bothVerified: true });

    const [stored] = await db.select().from(schema.intents);
    expect(stored).toMatchObject({ status: "paid", item: "Shoes" });
    expect(await publicTrust(db, seller)).toMatchObject({
      settledTrades: 1,
      independentCounterparties: 1,
    });
    const notes = await db.select().from(schema.notifications);
    expect(notes.map((n) => n.kind).sort()).toEqual(["trade_received", "trade_sent"]);
  });

  it("settles once when the same payment is seen many times at once", async () => {
    const intent = await createIntent(db, seller, { amount: "10" }, NOW);
    const paid = payment({ memo: memoFor(intent.shortCode) });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => settleIntent(db, intent.id, paid)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await db.select().from(schema.trades)).toHaveLength(1);
    expect(await db.select().from(schema.notifications)).toHaveLength(2);
  });

  it("takes the buyer from the chain, and gives strangers no reputation weight", async () => {
    const intent = await createIntent(db, seller, { amount: "10" }, NOW);
    const trade = await settleIntent(
      db,
      intent.id,
      payment({ from: "GSTRANGER", memo: memoFor(intent.shortCode) }),
    );
    expect(trade).toMatchObject({ buyerId: null, bothVerified: false });
    expect((await publicTrust(db, seller)).settledTrades).toBe(0);
  });

  it("does not count paying yourself or an unverified buyer", async () => {
    await addUser("fresh", { verifiedAt: null });
    for (const from of ["GSELLER", "GFRESH"]) {
      const intent = await createIntent(db, seller, { amount: "10" }, NOW);
      const trade = await settleIntent(
        db,
        intent.id,
        payment({ from, memo: memoFor(intent.shortCode) }),
      );
      expect(trade?.bothVerified).toBe(false);
    }
    expect((await publicTrust(db, seller)).score).toBe(0);
  });

  it("records an underpayment without settling", async () => {
    const intent = await createIntent(db, seller, { amount: "10" }, NOW);
    await checkIntents(db, [intent], async () => [
      payment({ amount: "4.0000000", memo: memoFor(intent.shortCode) }),
    ]);
    const [stored] = await db.select().from(schema.intents);
    expect(stored.status).toBe("open");
    expect(Number(stored.underpaidAmount)).toBe(4);
  });

  it("still settles a payment that lands just after expiry", async () => {
    const intent = await createIntent(db, seller, { amount: "10" }, NOW);
    const later = new Date(NOW.getTime() + INTENT_TTL_MS + 60_000);
    expect(effectiveStatus(intent, later)).toBe("expired");
    expect(await watchableIntents(db, later)).toHaveLength(1);
    const tooLate = new Date(NOW.getTime() + INTENT_TTL_MS + LATE_PAYMENT_GRACE_MS + 1);
    expect(await watchableIntents(db, tooLate)).toHaveLength(0);
  });

  it("keeps going when one seller's lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const other = await addUser("other");
    const a = await createIntent(db, other, { amount: "1" }, NOW);
    const b = await createIntent(db, seller, { amount: "10" }, NOW);
    const result = await checkIntents(db, [a, b], async (wallet) => {
      if (wallet === "GOTHER") throw new Error("down");
      return [payment({ memo: memoFor(b.shortCode) })];
    });
    expect(result).toMatchObject({ failedWallets: 1 });
    expect(result.settled).toHaveLength(1);
  });

  it("refuses requests that could never be paid", async () => {
    const noWallet = await addUser("nowallet", { walletAddress: null });
    await expect(createIntent(db, noWallet, { amount: "1" })).rejects.toMatchObject({
      reason: "seller_wallet_missing",
    });
    await expect(createIntent(db, seller, { amount: "0" })).rejects.toMatchObject({
      reason: "invalid_amount",
    });
  });
});

describe("feedback", () => {
  async function settledTrade() {
    const intent = await createIntent(db, seller, { amount: "10" }, NOW);
    const trade = await settleIntent(db, intent.id, payment({ memo: memoFor(intent.shortCode) }));
    return trade!;
  }

  it("lets a buyer's problem rating hit the seller's score", async () => {
    const trade = await settledTrade();
    const before = await publicTrust(db, seller);
    await rateTrade(db, trade.id, buyer, "problem", NOW);
    const after = await publicTrust(db, seller);
    expect(before.score).toBeGreaterThan(0);
    expect(after).toMatchObject({ score: 0, problems: 1 });
  });

  it("ignores the seller's rating of the buyer in the seller's own score", async () => {
    const trade = await settledTrade();
    await rateTrade(db, trade.id, seller, "problem", NOW);
    expect((await publicTrust(db, seller)).problems).toBe(0);
  });

  it("hides trades from strangers and closes after 72 hours", async () => {
    const trade = await settledTrade();
    const stranger = await addUser("stranger");
    await expect(tradeDetail(db, trade.id, stranger)).rejects.toMatchObject({ code: "not_found" });
    await expect(rateTrade(db, trade.id, stranger, "good", NOW)).rejects.toMatchObject({
      code: "not_found",
    });
    const late = new Date(trade.settledAt.getTime() + 73 * 3_600_000);
    await expect(rateTrade(db, trade.id, buyer, "good", late)).rejects.toMatchObject({
      reason: "feedback_closed",
    });
  });

  it("runs a dispute from opening to the other side's answer", async () => {
    const trade = await settledTrade();
    await openDispute(db, trade.id, buyer, "Shoes never came", NOW);
    await expect(openDispute(db, trade.id, seller, "x", NOW)).rejects.toMatchObject({
      reason: "dispute_exists",
    });
    await expect(respondToDispute(db, trade.id, buyer, "x")).rejects.toMatchObject({
      reason: "own_dispute",
    });
    expect((await tradeDetail(db, trade.id, seller, NOW)).dispute?.canRespond).toBe(true);
    await respondToDispute(db, trade.id, seller, "Sent on Monday");
    expect((await tradeDetail(db, trade.id, seller, NOW)).dispute).toMatchObject({
      status: "reviewing",
      canRespond: false,
    });
  });
});

describe("public data", () => {
  it("never exposes flags, uids or wallets", async () => {
    await recomputeTrust(db, seller.id);
    const view = JSON.stringify(await publicTrust(db, seller));
    expect(view).not.toMatch(/flags|uid|GSELLER/);
  });

  it("looks usernames up in any case and hides deleted people", async () => {
    expect((await findUserByUsername(db, "SELLER"))?.id).toBe(seller.id);
    await db.update(schema.users).set({ deletedAt: NOW }).where(eq(schema.users.id, seller.id));
    expect(await findUserByUsername(db, "seller")).toBeNull();
  });

  it("lists trades from each side", async () => {
    const intent = await createIntent(db, seller, { amount: "10", item: "Shoes" }, NOW);
    await settleIntent(db, intent.id, payment({ memo: memoFor(intent.shortCode) }));
    expect(await recentTrades(db, buyer.id)).toMatchObject([
      { role: "buyer", counterparty: "seller", amount: "10", item: "Shoes" },
    ]);
    expect(await recentTrades(db, seller.id)).toMatchObject([
      { role: "seller", counterparty: "buyer" },
    ]);
  });
});

describe("Scam Shield service", () => {
  const opinion = {
    verdict: "safe" as const,
    reasons: ["Looks normal"],
    nextStep: "Meet in public",
    model: "test-model",
    inputTokens: 10,
    outputTokens: 5,
  };
  const request = { text: "Is the phone still there?", images: [], locale: "en" };

  beforeEach(() => vi.stubEnv("ANTHROPIC_API_KEY", "test"));

  it("answers known scams from rules without calling the AI", async () => {
    const assess = vi.fn();
    const result = await checkForScam(
      db,
      buyer,
      { ...request, text: "send me your passphrase" },
      assess,
    );
    expect(result).toMatchObject({ verdict: "likely_scam", aiSkipped: "clear_pattern" });
    expect(assess).not.toHaveBeenCalled();
  });

  it("never lets the AI talk a rule match down", async () => {
    const result = await checkForScam(
      db,
      buyer,
      { ...request, text: "I buy at GCV price" },
      async () => opinion,
    );
    expect(result).toMatchObject({ verdict: "caution", source: "ai" });
  });

  it("does not call an unread screenshot safe", async () => {
    const images = [{ mediaType: "image/png" as const, data: "AAAA" }];
    const result = await checkForScam(db, null, { ...request, text: "", images });
    expect(result).toMatchObject({ verdict: "unchecked", aiSkipped: "signed_out" });
  });

  it("caches by content and stores no content", async () => {
    const assess = vi.fn(async () => opinion);
    await checkForScam(db, buyer, request, assess);
    await checkForScam(db, buyer, request, assess);
    expect(assess).toHaveBeenCalledTimes(1);
    const rows = await db.select().from(schema.scamChecks);
    expect(JSON.stringify(rows)).not.toContain("phone");
  });

  it("redacts a passphrase before the AI sees it", async () => {
    const assess = vi.fn(async () => opinion);
    const words =
      "abandon ability absent absorb abstract absurd abuse access accident account accuse achieve";
    const result = await checkForScam(db, buyer, { ...request, text: `look: ${words}` }, assess);
    expect(result.redacted).toBe(true);
    expect(JSON.stringify(assess.mock.calls)).not.toContain("abstract");
  });

  it("falls back to rules when the AI gives nothing usable", async () => {
    const result = await checkForScam(db, buyer, request, async () => null);
    expect(result).toMatchObject({ source: "rules", aiSkipped: "unavailable" });
  });
});
