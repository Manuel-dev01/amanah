import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { ChainPayment } from "@/lib/chain/horizon";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { checkIntents, createIntent, recentTrades } from "@/lib/intents/service";
import { normalizeAmount } from "@/lib/money";
import { checkGiveBacks, confirmGiveBack, offerGiveBack } from "@/lib/trades/give-back";
import { openDispute, rateTrade, tradeDetail } from "@/lib/trades/service";
import { publicTrust } from "@/lib/trust/service";
import { checkTrails } from "@/lib/trust/trails";
import { deleteUser } from "@/lib/users/service";

const NOW = new Date("2026-12-28T10:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
let db: Db;
let seller: User;
let buyer: User;
let n = 0;

async function addUser(username: string, linked = true): Promise<User> {
  const [user] = await db
    .insert(schema.users)
    .values({
      piUid: `uid-${username}`,
      username,
      walletAddress: linked ? `G${username.toUpperCase()}` : null,
      verifiedAt: linked ? NOW : null,
      recordPublicAt: NOW,
    })
    .returning();
  return user;
}
const paid = (from: string, amount: string, at: Date): ChainPayment => ({
  id: `op${++n}`,
  txHash: `hash${n}`,
  from,
  to: "GSELLER",
  amount,
  memo: null,
  ledger: 1,
  createdAt: at,
});
const load = async (id: string) =>
  (await db.select().from(schema.trades).where(eq(schema.trades.id, id)))[0];
/** A sale of 10 Pi that the buyer has a problem with. */
async function badSale(from = "GBUYER", who = buyer) {
  const intent = await createIntent(db, seller, { amount: "10" }, NOW);
  await db
    .update(schema.intents)
    .set({ claimedBy: who.id })
    .where(eq(schema.intents.id, intent.id));
  const [open] = await db.select().from(schema.intents).where(eq(schema.intents.id, intent.id));
  const { settled } = await checkIntents(db, [open], async () => [
    paid(from, normalizeAmount(open.payAmount!), later(1)),
  ]);
  await rateTrade(db, settled[0].id, who, "problem", later(2));
  return load(settled[0].id);
}
const chain = (...payments: ChainPayment[]) => ({
  history: async () => ({ payments, complete: true }),
});
const recordOf = async () => {
  const [fresh] = await db.select().from(schema.users).where(eq(schema.users.id, seller.id));
  return publicTrust(db, fresh);
};

beforeAll(async () => {
  db = await createPgliteDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate table users, trades, intents cascade`);
  seller = await addUser("seller");
  buyer = await addUser("buyer");
});

describe("giving the Pi back", () => {
  it("shows on the record beside the problem, and adds no buyer", async () => {
    const trade = await badSale();
    expect((await tradeDetail(db, trade.id, seller, NOW)).giveBack?.state).toBe("open");
    expect((await tradeDetail(db, trade.id, buyer, NOW)).giveBack).toBeNull();
    await offerGiveBack(db, trade, seller, later(5));
    const { giveBack } = await tradeDetail(db, trade.id, seller, NOW);
    expect(giveBack).toMatchObject({ state: "ready", wallet: "GBUYER" });
    expect(Number(giveBack!.amount)).toBeGreaterThan(Number(trade.amount));

    const back = paid("GOTHERWALLET", giveBack!.amount!, later(6));
    expect(await checkGiveBacks(db, chain(back))).toBe(1);
    expect((await tradeDetail(db, trade.id, buyer, NOW)).giveBack?.state).toBe("done");
    expect(await recordOf()).toMatchObject({
      problems: 1,
      problemsGivenBack: 1,
      independentCounterparties: 0,
      latestProblem: { givenBack: true },
    });
    // Even when the buyer is happy now, nothing was really sold.
    await rateTrade(db, trade.id, buyer, "good", later(9));
    expect(await recordOf()).toMatchObject({
      problems: 0,
      independentCounterparties: 0,
      returnedSales: 1,
    });
  });

  it("asks a buyer first whose wallet nobody proved", async () => {
    const guest = await addUser("guest", false);
    const trade = await badSale("GEXCHANGE", guest);
    await offerGiveBack(db, trade, seller, later(5));
    expect((await tradeDetail(db, trade.id, seller, NOW)).giveBack).toMatchObject({
      state: "asked",
      wallet: null,
    });
    expect((await recentTrades(db, guest.id, { now: NOW }))[0].giveBackAsks).toBe(true);
    const back = paid("GSELLER", "10", later(6));
    expect(await checkGiveBacks(db, chain(back))).toBe(0);

    await confirmGiveBack(db, await load(trade.id), guest, false);
    expect((await tradeDetail(db, trade.id, seller, NOW)).giveBack).toMatchObject({
      state: "elsewhere",
      wallet: null,
    });
    await confirmGiveBack(db, await load(trade.id), guest, true);
    // Too late to say no: the Pi may be on its way.
    await confirmGiveBack(db, await load(trade.id), guest, false);
    expect((await tradeDetail(db, trade.id, seller, NOW)).giveBack?.state).toBe("ready");
    expect(await checkGiveBacks(db, chain(back))).toBe(1);
  });

  it("only lets each of them do their own part", async () => {
    const trade = await badSale();
    await expect(offerGiveBack(db, trade, buyer)).rejects.toThrow();
    await expect(confirmGiveBack(db, trade, seller, true)).rejects.toThrow();
  });

  it("doesn't accept less, older Pi or one payment for two trades", async () => {
    const [one, two] = [await badSale(), await badSale()];
    await offerGiveBack(db, one, seller, later(5));
    await offerGiveBack(db, two, seller, later(5));
    const amounts = [(await load(one.id)).giveBackAmount, (await load(two.id)).giveBackAmount];
    expect(new Set(amounts).size).toBe(2);
    expect(await checkGiveBacks(db, chain(paid("GSELLER", "9", later(6))))).toBe(0);
    expect(await checkGiveBacks(db, chain(paid("GFRIEND", "10", later(6))))).toBe(0);
    // The buyer's own payments for the sales can't stand for a return.
    expect(
      await checkGiveBacks(
        db,
        chain({ ...paid("GSELLER", "10.02", later(6)), txHash: one.txHash }),
      ),
    ).toBe(0);
    const single = paid("GSELLER", "10.02", later(6));
    expect(await checkGiveBacks(db, chain(single))).toBe(1);
    expect(await checkGiveBacks(db, chain(single))).toBe(0);
    // Both sales are one buyer's. One is still open, so the record doesn't claim it.
    expect(await recordOf()).toMatchObject({ problems: 1, problemsGivenBack: 0 });
  });

  it("isn't offered for a good sale or once the buyer deleted their data", async () => {
    const trade = await badSale();
    await rateTrade(db, trade.id, buyer, "good", later(3));
    expect((await tradeDetail(db, trade.id, seller, NOW)).giveBack).toBeNull();
    await openDispute(db, trade.id, buyer, { reason: "late", statement: "It came too late." }, NOW);
    expect((await tradeDetail(db, trade.id, seller, NOW)).giveBack?.state).toBe("open");
    await deleteUser(db, buyer, later(4));
    expect((await tradeDetail(db, trade.id, seller, NOW)).giveBack).toBeNull();
  });

  it("notices a seller who sent it back without telling us", async () => {
    const trade = await badSale();
    await checkTrails(db, { ids: [trade.id], ...chain(paid("GSELLER", "10", later(30))) });
    expect(await recordOf()).toMatchObject({ problems: 1, problemsGivenBack: 1 });
  });
});
