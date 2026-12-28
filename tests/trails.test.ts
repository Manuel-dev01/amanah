import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { ChainPayment, History } from "@/lib/chain/horizon";
import { followTrail, type Sale } from "@/lib/chain/trail";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { publicTrust, recomputeTrust } from "@/lib/trust/service";
import { checkTrails } from "@/lib/trust/trails";

const NOW = new Date("2026-12-24T10:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const sale: Sale = {
  buyerWallet: "GBUYER",
  sellerWallet: "GSELLER",
  amount: "10",
  settledAt: daysAgo(5),
};
let n = 0;
const paid = (from: string, amount: string, days: number): ChainPayment => ({
  id: `op${++n}`,
  txHash: `hash${n}`,
  from,
  to: "",
  amount,
  memo: null,
  ledger: 1,
  createdAt: daysAgo(days),
});
const ledger = (wallets: Record<string, ChainPayment[]>, busy: string[] = []) =>
  vi.fn(async (wallet: string): Promise<History> => ({
    payments: wallets[wallet] ?? [],
    complete: !busy.includes(wallet),
  }));
const trailOf = (wallets: Record<string, ChainPayment[]>, busy?: string[]) =>
  followTrail(sale, ledger(wallets, busy));

describe("following the Pi", () => {
  it.each([
    ["back after the sale", paid("GSELLER", "10", 4)],
    ["out before the sale", paid("GSELLER", "10.02", 6)],
    ["back a little less", paid("GSELLER", "7.5", 4)],
    ["out as part of a larger sum", paid("GSELLER", "80", 6)],
  ])("sees Pi go %s", async (_name, payment) => {
    expect(await trailOf({ GBUYER: [payment] })).toMatchObject({
      trail: "returned",
      txHash: payment.txHash,
    });
  });

  it("sees it go through one wallet in between", async () => {
    const last = paid("GFRIEND", "9.9", 3);
    expect(await trailOf({ GBUYER: [last], GFRIEND: [paid("GSELLER", "10", 4)] })).toEqual({
      trail: "returned",
      txHash: last.txHash,
    });
    // The friend had paid the buyer before the seller paid the friend.
    expect(
      await trailOf({ GBUYER: [paid("GFRIEND", "9.9", 6)], GFRIEND: [paid("GSELLER", "10", 4)] }),
    ).toMatchObject({ trail: "clear" });
  });

  it.each([
    ["other people's Pi", { GBUYER: [paid("GSALARY", "10", 6)] }],
    ["much less than the sale", { GBUYER: [paid("GSELLER", "2", 4)] }],
    ["something long ago", { GBUYER: [paid("GSELLER", "10", 36)] }],
    ["nothing at all", {}],
  ])("doesn't mind %s", async (_name, wallets) => {
    expect(await trailOf(wallets)).toEqual({ trail: "clear", txHash: null });
  });

  it("says so when a wallet is too busy, and never blames an exchange", async () => {
    expect(await trailOf({}, ["GBUYER"])).toMatchObject({ trail: "busy" });
    const through = { GBUYER: [paid("GEXCHANGE", "10", 3)], GEXCHANGE: [paid("GSELLER", "10", 4)] };
    expect(await trailOf(through, ["GEXCHANGE"])).toMatchObject({ trail: "clear" });
  });
});

describe("sales whose Pi went back", () => {
  let db: Db;
  let seller: User;
  const add = async (username: string) =>
    (
      await db
        .insert(schema.users)
        .values({ piUid: `uid-${username}`, username })
        .returning()
    )[0];
  async function sell(buyer: User, days = 5) {
    const id = `intent${++n}`;
    await db.insert(schema.intents).values({
      id,
      shortCode: id,
      sellerId: seller.id,
      amount: "10",
      network: "testnet",
      sellerWallet: "GSELLER",
      status: "paid",
      expiresAt: NOW,
    });
    const [trade] = await db
      .insert(schema.trades)
      .values({
        intentId: id,
        network: "testnet",
        buyerId: buyer.id,
        buyerWallet: `G${buyer.username.toUpperCase()}`,
        sellerId: seller.id,
        amount: "10",
        txHash: id,
        memo: id,
        settledAt: daysAgo(days),
        buyerLinked: true,
      })
      .returning();
    await db.insert(schema.ratings).values({ tradeId: trade.id, raterId: buyer.id, value: "good" });
    return trade;
  }
  const people = async () => {
    const { independentCounterparties, returnedSales } = await publicTrust(db, seller);
    return [independentCounterparties, returnedSales];
  };

  beforeEach(async () => {
    db = await createPgliteDb();
    seller = await add("seller");
  });

  it("leave the record, and are looked at once a day for a month", async () => {
    for (const name of ["ada", "bola"]) await sell(await add(name));
    await recomputeTrust(db, seller.id, NOW);
    expect(await people()).toEqual([2, 0]);

    const wallets: Record<string, ChainPayment[]> = {};
    const history = ledger(wallets);
    expect(await checkTrails(db, { now: NOW, history })).toEqual({ checked: 2, returned: 0 });
    expect(await checkTrails(db, { now: NOW, history })).toEqual({ checked: 0, returned: 0 });
    // A day later the seller has sent Ada her Pi back, outside Amanah.
    wallets.GADA = [paid("GSELLER", "10", 0)];
    const tomorrow = daysAgo(-1);
    expect(await checkTrails(db, { now: tomorrow, history })).toEqual({ checked: 2, returned: 1 });
    expect(await people()).toEqual([1, 1]);
    // What went back stays so, and old sales are left alone.
    expect((await checkTrails(db, { now: daysAgo(-2), history })).checked).toBe(1);
    expect((await checkTrails(db, { now: daysAgo(-40), history })).checked).toBe(0);
  });

  it("are tried again when Pi's server doesn't answer", async () => {
    const trade = await sell(await add("ada"));
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    const down = vi.fn(async () => {
      throw new Error("down");
    });
    expect(await checkTrails(db, { now: NOW, history: down })).toEqual({ checked: 0, returned: 0 });
    quiet.mockRestore();
    const [row] = await db.select().from(schema.trades).where(eq(schema.trades.id, trade.id));
    expect(row.trailCheckedAt).toBeNull();
    expect(
      (await checkTrails(db, { ids: [trade.id], now: NOW, history: ledger({}) })).checked,
    ).toBe(1);
  });
});
