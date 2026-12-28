import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { sessionUser, startSession } from "@/lib/auth/session";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { checkIntents, createIntent } from "@/lib/intents/service";
import { normalizeAmount } from "@/lib/money";
import { assertExpected, setPayoutAddress } from "@/lib/payments/wallet";
import type { PiIdentity } from "@/lib/pi/identity";
import { overQuotaIn, sendNotifications } from "@/lib/pi/platform";
import { remindBuyers } from "@/lib/trades/reminders";
import { praiseTrade, rateTrade, tradeDetail } from "@/lib/trades/service";
import { countPraise } from "@/lib/trust/praise";
import { publicTrust, recomputeTrust } from "@/lib/trust/service";
import { deleteUser, noteVisit } from "@/lib/users/service";

const NOW = new Date("2026-12-28T10:00:00Z");
const DAY = 86_400_000;
const later = (days: number) => new Date(NOW.getTime() + days * DAY);
const WALLET = `G${"A".repeat(55)}`;
const OTHER = `G${"B".repeat(55)}`;
let db: Db;
let n = 0;

const pioneer = (over: Partial<PiIdentity> = {}): PiIdentity => ({
  uid: "uid-1",
  username: "Ada",
  preferredLanguage: null,
  wallets: [WALLET],
  migratedWallets: [WALLET],
  ourApp: true,
  ...over,
});
const load = async (id: string) =>
  (await db.select().from(schema.users).where(eq(schema.users.id, id)))[0];
async function addUser(username: string): Promise<User> {
  const [user] = await db
    .insert(schema.users)
    .values({
      piUid: `uid-${username}`,
      username,
      walletAddress: `G${username.toUpperCase()}`,
      verifiedAt: NOW,
      recordPublicAt: NOW,
    })
    .returning();
  return user;
}
async function pay(seller: User, buyer: User) {
  const intent = await createIntent(db, seller, { amount: "10" }, NOW);
  const { settled } = await checkIntents(db, [intent], async () => [
    {
      id: `op${++n}`,
      txHash: `hash${n}`,
      from: buyer.walletAddress!,
      to: intent.sellerWallet,
      amount: normalizeAmount(intent.payAmount!),
      memo: null,
      ledger: 1,
      createdAt: NOW,
    },
  ]);
  return settled[0].id;
}

beforeAll(async () => {
  db = await createPgliteDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate table users, trades, intents cascade`);
});
afterEach(() => vi.unstubAllGlobals());

describe("someone Pi knows under a new uid", () => {
  const quiet = { wallets: null, migratedWallets: null };

  it("gets the account, and the record only with the wallet they had", async () => {
    const before = await startSession(db, pioneer(), "en", NOW);
    await db
      .update(schema.users)
      .set({ recordPublicAt: NOW, checkableAt: NOW })
      .where(eq(schema.users.id, before.user.id));

    const moved = await startSession(db, pioneer({ uid: "uid-2", ...quiet }), "en", NOW);
    expect(moved.user).toMatchObject({
      id: before.user.id,
      piUid: "uid-2",
      personKey: before.user.personKey,
      walletAddress: null,
      verifiedAt: null,
      recordPublicAt: null,
      checkableAt: null,
    });
    expect(await sessionUser(db, before.token, NOW)).toBeNull();
    expect(() => assertExpected(moved.user, OTHER)).toThrow("earlier_wallet_needed");
    expect(() => assertExpected(moved.user, WALLET)).not.toThrow();
    await expect(setPayoutAddress(db, moved.user, OTHER, async () => NOW)).rejects.toThrow(
      "earlier_wallet_needed",
    );

    // Pi names some other wallet: still not them.
    const wrong = pioneer({ uid: "uid-2", wallets: [OTHER], migratedWallets: [OTHER] });
    expect((await startSession(db, wrong, "en", NOW)).user).toMatchObject({
      walletAddress: null,
      verifiedAt: null,
    });
    const right = await startSession(db, pioneer({ uid: "uid-2" }), "en", NOW);
    expect(right.user).toMatchObject({
      walletAddress: WALLET,
      returnWallet: null,
      personKey: before.user.personKey,
    });
  });

  it("never moves for a sign-in that Pi didn't say is ours", async () => {
    const { user } = await startSession(db, pioneer(), "en", NOW);
    await expect(
      startSession(db, pioneer({ uid: "uid-2", ourApp: false }), "en", NOW),
    ).rejects.toThrow("account_conflict");
    expect((await load(user.id)).piUid).toBe("uid-1");
  });

  it("never merges two accounts", async () => {
    await startSession(db, pioneer(), "en", NOW);
    const eve = pioneer({ uid: "uid-2", username: "Eve", ...quiet });
    await startSession(db, eve, "en", NOW);
    await expect(startSession(db, { ...eve, username: "ada" }, "en", NOW)).rejects.toThrow(
      "account_conflict",
    );
  });
});

describe("someone who deletes a bad record and starts again", () => {
  it("shows how many buyers had a problem, and nothing after good sales only", async () => {
    const quiet = { wallets: null, migratedWallets: null };
    const first = (await startSession(db, pioneer(), "en", NOW)).user;
    const [ada, bola] = [await addUser("buyer_a"), await addUser("buyer_b")];
    for (const buyer of [ada, ada, bola]) {
      await rateTrade(db, await pay(first, buyer), buyer, "problem", NOW);
    }
    await rateTrade(db, await pay(first, bola), bola, "good", NOW);
    expect((await publicTrust(db, first)).earlierProblems).toBe(0);
    await deleteUser(db, first, NOW);

    const again = (await startSession(db, pioneer(quiet), "en", NOW)).user;
    expect(again.id).not.toBe(first.id);
    const trust = await publicTrust(db, again);
    expect(trust).toMatchObject({ earlierProblems: 2, problems: 0, settledTrades: 0 });
    expect(trust.explanation).toContain("2 buyers reported a problem");

    const other = await startSession(
      db,
      pioneer({ uid: "uid-9", username: "Zed", ...quiet }),
      "en",
      NOW,
    );
    expect((await publicTrust(db, other.user)).earlierProblems).toBe(0);
  });
});

describe("one person over Pi's quota", () => {
  const note = (user_uid: string) => ({ user_uid, title: "t", body: "b", subroute: "/" });

  it("doesn't keep the others from hearing", async () => {
    vi.stubEnv("PI_NETWORK_API_KEY", "test-key");
    const sent: string[][] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      const uids = JSON.parse(init.body).notifications.map(
        (one: { user_uid: string }) => one.user_uid,
      );
      sent.push(uids);
      return uids.includes("b")
        ? Response.json({ error: "Notification quota exceeded for users: b" }, { status: 403 })
        : Response.json({
            delivered_notifications: uids.map((user_uid: string) => ({ user_uid })),
          });
    });
    expect(await sendNotifications([note("a"), note("b"), note("c")])).toEqual(["a", "c"]);
    expect(sent).toEqual([
      ["a", "b", "c"],
      ["a", "c"],
    ]);
    vi.unstubAllEnvs();
  });

  it("only believes names it sent", () => {
    expect(overQuotaIn("quota exceeded for users: x, a", ["a", "ab"])).toEqual(new Set(["a"]));
    expect(overQuotaIn("Forbidden: a", ["a"]).size).toBe(0);
  });
});

describe("reminding buyers", () => {
  const reminders = () =>
    db
      .select()
      .from(schema.notifications)
      .where(and(eq(schema.notifications.kind, "trade_did_it_arrive")));

  it("asks after 3 and 10 days, then never again", async () => {
    const [seller, buyer] = [await addUser("seller"), await addUser("buyer")];
    await pay(seller, buyer);
    const asked = [];
    for (const day of [1, 2.9, 3, 4, 9, 10, 11, 20, 29]) {
      await db.execute(
        sql`update notifications set created_at = ${later(3).toISOString()}::timestamptz where kind = 'trade_did_it_arrive'`,
      );
      asked.push([day, await remindBuyers(db, later(day))]);
    }
    expect(asked.filter(([, count]) => count)).toEqual([
      [3, 1],
      [10, 1],
    ]);
    expect((await reminders()).every(({ userId }) => userId === buyer.id)).toBe(true);
  });

  it("leaves people alone who answered or don't want news", async () => {
    const seller = await addUser("seller");
    const [ada, bola] = [await addUser("ada"), await addUser("bola")];
    await rateTrade(db, await pay(seller, ada), ada, "good", NOW);
    await pay(seller, bola);
    await db
      .update(schema.users)
      .set({ notifyPayments: false })
      .where(eq(schema.users.id, bola.id));
    expect(await remindBuyers(db, later(5))).toBe(0);
  });
});

describe("kind words", () => {
  it("counts different buyers, and never shows a single one", () => {
    expect(
      countPraise([
        { buyer: "a", praise: ["quick", "packed"] },
        { buyer: "a", praise: ["quick"] },
        { buyer: "b", praise: ["quick"] },
        { buyer: "c", praise: null },
      ]),
    ).toEqual({ quick: 2 });
  });

  it("belong to a happy buyer, two at most, and go when they change their mind", async () => {
    const seller = await addUser("seller");
    const buyers = [await addUser("ada"), await addUser("bola")];
    const ids: string[] = [];
    for (const buyer of buyers) {
      const id = await pay(seller, buyer);
      ids.push(id);
      await expect(praiseTrade(db, id, buyer, ["quick"], NOW)).rejects.toThrow();
      await rateTrade(db, id, buyer, "good", NOW);
      await praiseTrade(db, id, buyer, ["quick", "described", "packed"], NOW);
      expect((await tradeDetail(db, id, buyer, NOW)).praise?.picked).toEqual([
        "quick",
        "described",
      ]);
    }
    await expect(praiseTrade(db, ids[0], seller, ["quick"], NOW)).rejects.toThrow();
    expect((await publicTrust(db, await load(seller.id))).praise).toEqual({
      quick: 2,
      described: 2,
    });
    await rateTrade(db, ids[0], buyers[0], "problem", NOW);
    expect((await publicTrust(db, await load(seller.id))).praise).toEqual({});
    expect((await tradeDetail(db, ids[0], buyers[0], NOW)).praise).toBeNull();
  });
});

it("tells old silence from fresh waiting", async () => {
  const [seller, buyer] = [await addUser("seller"), await addUser("buyer")];
  await pay(seller, buyer);
  await recomputeTrust(db, seller.id, later(29));
  expect(await publicTrust(db, seller)).toMatchObject({ unconfirmed: 1, unanswered: 0 });
  await recomputeTrust(db, seller.id, later(31));
  expect(await publicTrust(db, seller)).toMatchObject({ unconfirmed: 1, unanswered: 1 });
});

it("notes each day once", async () => {
  const { id } = await addUser("ada");
  for (const day of [0, 0, 1, 1, 2]) await noteVisit(db, { id }, later(day));
  expect(await db.select().from(schema.visits)).toHaveLength(3);
  // The request that deletes an account also counts as a visit, but comes later.
  const user = await addUser("bola");
  await deleteUser(db, user, NOW);
  await noteVisit(db, user, NOW);
  expect(await db.select().from(schema.visits)).toHaveLength(3);
});
