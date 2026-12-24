import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { forgetOldLimits, hitDatabase } from "@/lib/api/rate-limit";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { salesNumbers } from "@/lib/sales/service";
import { MIN_CHECKS, safetyReport } from "@/lib/shield/report";
import { checkForScam } from "@/lib/shield/service";

const NOW = new Date("2026-12-24T10:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

let db: Db;
let seller: User;
let ada: User;
let made = 0;

const addUser = async (username: string) =>
  (
    await db
      .insert(schema.users)
      .values({ piUid: `uid-${username}`, username })
      .returning()
  )[0];

async function sale(
  days: number,
  amount: string,
  item: string | null,
  buyer: User | string,
  network: "testnet" | "mainnet" = "testnet",
) {
  const id = `intent${++made}`;
  const settledAt = daysAgo(days);
  await db.insert(schema.intents).values({
    id,
    shortCode: id,
    sellerId: seller.id,
    amount,
    item,
    network,
    sellerWallet: "GSELLER",
    expiresAt: settledAt,
  });
  const [trade] = await db
    .insert(schema.trades)
    .values({
      intentId: id,
      network,
      buyerId: typeof buyer === "string" ? null : buyer.id,
      buyerWallet: typeof buyer === "string" ? buyer : `G${buyer.username}${made}`,
      sellerId: seller.id,
      amount,
      txHash: `hash${made}`,
      memo: id,
      settledAt,
      bothVerified: true,
    })
    .returning();
  return trade;
}

const check = (
  hash: string,
  verdict: "safe" | "caution" | "likely_scam",
  tricks: string[] = [],
  createdAt = daysAgo(1),
) =>
  db.insert(schema.scamChecks).values({
    contentHash: hash,
    verdict,
    tricks,
    reasons: [],
    nextStep: "",
    model: "m",
    createdAt,
  });

beforeAll(async () => {
  db = await createPgliteDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate table users, scam_checks, rate_limits cascade`);
  seller = await addUser("seller");
  ada = await addUser("ada");
});

describe("a shop's numbers", () => {
  it("are empty for a new shop", async () => {
    const none = { received: "0", sales: 0, buyers: 0 };
    expect(await salesNumbers(db, seller, NOW)).toEqual({
      now: none,
      before: none,
      cameBack: 0,
      best: [],
    });
  });

  it("count people, not payments, and keep the two months apart", async () => {
    await sale(1, "10.5", "Phone case", ada);
    // Another wallet, the same person.
    await sale(2, "10.5", "phone case ", ada);
    await sale(3, "40", "Dress", "GSTRANGER");
    await sale(4, "1", null, "GOTHER");
    await sale(45, "7", "Dress", "GSTRANGER");
    await sale(70, "99", "Dress", "GOLD");
    await sale(1, "500", "Car", ada, "mainnet");
    expect(await salesNumbers(db, seller, NOW)).toEqual({
      now: { received: "62", sales: 4, buyers: 3 },
      before: { received: "7", sales: 1, buyers: 1 },
      cameBack: 2,
      best: [
        { item: expect.stringMatching(/phone case/i), sales: 2, received: "21" },
        { item: "Dress", sales: 1, received: "40" },
      ],
    });
    expect((await salesNumbers(db, ada, NOW)).now.sales).toBe(0);
  });
});

describe("the public scam report", () => {
  it("shows no results until there are enough messages", async () => {
    for (let i = 1; i < MIN_CHECKS; i++) await check(`h${i}`, "likely_scam", ["urgency"]);
    // The same message again is still one message.
    await check("h1", "likely_scam", ["urgency"]);
    expect(await safetyReport(db, NOW)).toMatchObject({ checks: MIN_CHECKS - 1, found: null });
  });

  it("counts verdicts and tricks of the last seven days", async () => {
    for (let i = 0; i < 14; i++) await check(`safe${i}`, "safe");
    for (let i = 0; i < 4; i++) await check(`scam${i}`, "likely_scam", ["passphrase", "urgency"]);
    await check("scam0", "likely_scam", ["passphrase", "urgency"]);
    await check("scam4", "likely_scam", ["passphrase"]);
    await check("care", "caution", ["off_app"]);
    await check("old", "likely_scam", ["gcv_price"], daysAgo(8));
    const trade = await sale(2, "1", null, ada);
    await sale(9, "1", null, ada);
    await sale(1, "1", null, ada, "mainnet");
    await db.insert(schema.disputes).values({
      tradeId: trade.id,
      openedBy: ada.id,
      openerStatement: "x",
      createdAt: daysAgo(1),
    });
    expect(await safetyReport(db, NOW)).toEqual({
      from: daysAgo(7),
      to: NOW,
      checks: 20,
      found: {
        scams: 5,
        careful: 1,
        tricks: [
          { code: "passphrase", count: 5 },
          { code: "urgency", count: 4 },
        ],
      },
      trades: 1,
      problems: 1,
    });
  });

  it("learns from known tricks, but only from people who are signed in", async () => {
    const request = { text: "send me your passphrase", images: [], locale: "en" as const };
    const assess = vi.fn();
    await checkForScam(db, null, request, assess);
    expect(await db.select().from(schema.scamChecks)).toHaveLength(0);
    await checkForScam(db, ada, request, assess);
    const rows = await db.select().from(schema.scamChecks);
    expect(rows).toMatchObject([{ verdict: "likely_scam", model: "rules" }]);
    expect(rows[0].tricks).toContain("passphrase");
    expect(JSON.stringify(rows)).not.toContain("send me");
    expect(assess).not.toHaveBeenCalled();
  });
});

describe("a limit kept in the database", () => {
  it("counts every hit, also at the same moment, and starts again after the window", async () => {
    const hits = await Promise.all([1, 2, 3].map(() => hitDatabase(db, "ai:1.2.3.4", 600, NOW)));
    expect(hits.sort()).toEqual([1, 2, 3]);
    expect(await hitDatabase(db, "ai:other", 600, NOW)).toBe(1);
    const [row] = await db.select().from(schema.rateLimits);
    expect(row.keyHash).not.toContain("1.2.3.4");

    const later = new Date(NOW.getTime() + 600_000);
    expect(await hitDatabase(db, "ai:1.2.3.4", 600, later)).toBe(1);
    expect(await hitDatabase(db, "ai:1.2.3.4", 600, later)).toBe(2);
    await forgetOldLimits(db, new Date(later.getTime() + 1));
    expect(await db.select().from(schema.rateLimits)).toHaveLength(1);
  });
});
