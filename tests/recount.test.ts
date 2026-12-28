import { randomBytes } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { findMine, lookUp, openThem, recount } from "@/lib/client/recount";
import { circleSeller, honestSeller, problemSeller, recordOf } from "@/lib/examples";
import { checkIntents, createIntent } from "@/lib/intents/service";
import { normalizeAmount } from "@/lib/money";
import { rateTrade, tradeDetail } from "@/lib/trades/service";
import { allowCheck, openPicked, openSales } from "@/lib/trust/open-sales";
import { computeTrust, type TrustTrade } from "@/lib/trust/engine";
import { countBuyers, keyOf, pickSales, sealOf, type OpenSale } from "@/lib/trust/sales";
import { publicTrust } from "@/lib/trust/service";
import { deleteUser } from "@/lib/users/service";

const NOW = new Date("2026-12-28T10:00:00Z");
let db: Db;
let seller: User;
let n = 0;
/** What Pi's server would say, by transaction. */
const chain = new Map<string, object>();

async function addUser(username: string): Promise<User> {
  const [user] = await db
    .insert(schema.users)
    .values({
      piUid: `uid-${username}`,
      username,
      walletAddress: `G${username.toUpperCase()}`,
      verifiedAt: NOW,
      recordPublicAt: NOW,
      checkableAt: username === "seller" ? NOW : null,
    })
    .returning();
  return user;
}
async function sale(buyer: User, said: "good" | "problem" = "good", allow = true) {
  const intent = await createIntent(db, seller, { amount: "10" }, NOW);
  const txHash = randomBytes(32).toString("hex");
  const from = buyer.walletAddress!;
  const createdAt = new Date(NOW.getTime() + ++n * 1000);
  const amount = normalizeAmount(intent.payAmount!);
  const payment = {
    id: txHash,
    txHash,
    from,
    to: "GSELLER",
    amount,
    memo: null,
    ledger: 1,
    createdAt,
  };
  const { settled } = await checkIntents(db, [intent], async () => [payment]);
  await rateTrade(db, settled[0].id, buyer, said, createdAt);
  await allowCheck(db, settled[0].id, buyer, allow);
  chain.set(txHash, {
    type: "payment",
    asset_type: "native",
    from,
    to: "GSELLER",
    transaction_successful: true,
    created_at: createdAt.toISOString(),
  });
  return { id: settled[0].id, txHash };
}

beforeAll(async () => {
  db = await createPgliteDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate table users, trades, intents cascade`);
  chain.clear();
  seller = await addUser("seller");
  vi.stubGlobal("fetch", async (address: string) => {
    const url = new URL(address, "https://amanah.test");
    const tx = /transactions\/(\w+)\/payments/.exec(url.pathname)?.[1];
    if (tx) {
      const found = chain.get(tx);
      return found
        ? Response.json({ _embedded: { records: [found] } })
        : new Response(null, { status: 404 });
    }
    const open = url.searchParams.get("open");
    return Response.json(
      open === null
        ? await openSales(db, "seller", NOW)
        : { opened: await openPicked(db, "seller", open.split(",")) },
    );
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("the verdict on each sale", () => {
  it("always adds up to the record's number", () => {
    const people = Array.from({ length: 14 }, (_, i) => `p${i}`);
    const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
    const worlds = [
      honestSeller(),
      circleSeller(4, 3),
      circleSeller(4, 3, true),
      problemSeller(false),
    ];
    for (let round = 0; round < 200; round++) {
      worlds.push({
        seller: "p0",
        city: "",
        people: people.map((id) => ({ id, since: new Date("2026-01-01"), city: null })),
        trades: Array.from({ length: 40 }, (_, i): TrustTrade => {
          const problem = Math.random() < 0.1;
          return {
            id: `t${i}`,
            buyerId: pick(people),
            sellerId: Math.random() < 0.6 ? "p0" : pick(people),
            amount: pick([0.05, 1, 10, 10, 200]),
            settledAt: new Date(NOW.getTime() - Math.random() * 60 * 86_400_000),
            arrived: !problem && Math.random() < 0.9,
            buyerLinked: Math.random() < 0.9,
            buyerWallet: pick(people),
            problem,
            returned: Math.random() < 0.1,
          };
        }),
      });
    }
    for (const world of worlds) {
      const result = world.city
        ? recordOf(world)
        : computeTrust(
            world.seller,
            world.trades,
            new Map(world.people.map((p) => [p.id, p])),
            NOW,
          );
      const counted = new Set(result.verdicts.filter((v) => v.counts).map((v) => v.buyerId));
      expect(counted.size).toBe(result.independentCounterparties);
      expect(result.verdicts.length).toBe(result.settledTrades);
      expect(result.verdicts.filter((v) => v.why === "small").length).toBe(result.smallSales);
    }
  });
});

describe("counting a record again", () => {
  it("counts on the phone and finds the payments at Pi", async () => {
    const [ada, bola] = [await addUser("ada"), await addUser("bola")];
    const first = await sale(ada);
    await sale(ada);
    await sale(bola);
    await sale(await addUser("quiet"), "good", false);
    const result = await recount("seller");
    expect(result).toMatchObject({ buyers: 3, agrees: true, canOpen: 3 });
    const opened = await openThem("seller", result.picked);
    const wallets = await Promise.all(
      result.picked.map(async (one) => (await lookUp(one, opened.get(one.key)))?.from),
    );
    expect(wallets.sort()).toEqual(["GADA", "GADA", "GBOLA"]);
    expect(await findMine("seller", first.id)).toBe(true);
    expect((await publicTrust(db, seller)).independentCounterparties).toBe(3);
  });

  it("notices a payment that isn't there, failed, went elsewhere or was swapped", async () => {
    const { txHash } = await sale(await addUser("ada"));
    const { picked } = await recount("seller");
    const [one] = picked;
    const opened = (await openThem("seller", picked)).get(one.key)!;
    const real = chain.get(txHash)!;
    expect(await lookUp(one, opened)).not.toBeNull();
    for (const wrong of [
      { to: "GSOMEONE" },
      { transaction_successful: false },
      { created_at: "2025-01-01T00:00:00Z" },
      { from: "GSELLER" },
    ]) {
      chain.set(txHash, { ...real, ...wrong });
      expect(await lookUp(one, opened)).toBeNull();
    }
    chain.delete(txHash);
    expect(await lookUp(one, opened)).toBeNull();
    const other = randomBytes(32).toString("hex");
    chain.set(other, real);
    expect(await lookUp(one, { ...opened, tx: other })).toBeNull();
    expect(await lookUp(one, undefined)).toBeNull();
  });

  it("never opens problems, sales without a tick or a stranger's guess", async () => {
    const ada = await addUser("ada");
    const good = await sale(ada);
    const bad = await sale(ada, "problem");
    const quiet = await sale(await addUser("quiet"), "good", false);
    const { sales } = await openSales(db, "seller", NOW);
    const of = async (id: string) => sales.find(({ key }) => key === keys.get(id))!;
    const keys = new Map(
      await Promise.all([good, bad, quiet].map(async ({ id }) => [id, await keyOf(id)] as const)),
    );
    expect((await of(bad.id)).sealed).toBeNull();
    expect((await of(quiet.id)).sealed).toBeNull();
    // Opening the good sale mustn't show who reported the bad one.
    expect((await of(bad.id)).buyer).not.toBe((await of(good.id)).buyer);
    const all = await openPicked(db, "seller", [...keys.values(), "0".repeat(24)]);
    expect(all.map(({ tx }) => tx)).toEqual([good.txHash]);
    const text = JSON.stringify(sales);
    for (const secret of ["ada", "GADA", "GSELLER", good.txHash, good.id, ada.id, seller.id]) {
      expect(text).not.toContain(secret);
    }
  });

  it("is off until the seller says so, and closes when the buyer leaves", async () => {
    const ada = await addUser("ada");
    const { id } = await sale(ada);
    expect((await tradeDetail(db, id, ada, NOW)).check).toEqual({ allowed: true });
    expect((await tradeDetail(db, id, seller, NOW)).check).toBeNull();
    await expect(allowCheck(db, id, seller, true)).rejects.toThrow();
    await deleteUser(db, ada, NOW);
    const { sales, buyers } = await openSales(db, "seller", NOW);
    expect(buyers).toBe(1);
    expect(sales[0].sealed).toBeNull();
    await db.update(schema.users).set({ checkableAt: null }).where(eq(schema.users.id, seller.id));
    await expect(openSales(db, "seller", NOW)).rejects.toThrow("record_not_checkable");
    await expect(openPicked(db, "seller", [])).rejects.toThrow("record_not_checkable");
  });
});

it("picks at most five, only from those that count and can be opened", async () => {
  const sealed = await sealOf({ tx: "a", wallet: "b", salt: "00" });
  const make = (i: number, over: Partial<OpenSale> = {}): OpenSale => ({
    key: `${i}`,
    month: "2026-12",
    said: "arrived",
    buyer: `${i % 7}`,
    counts: true,
    why: null,
    sealed,
    ...over,
  });
  const list = [
    ...Array.from({ length: 20 }, (_, i) => make(i)),
    make(90, { sealed: null }),
    make(91, { counts: false, why: "circle", buyer: "x" }),
  ];
  expect(countBuyers(list)).toBe(7);
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const picked = pickSales(list);
    expect(new Set(picked.map(({ key }) => key)).size).toBe(5);
    picked.forEach(({ key }) => seen.add(key));
  }
  expect(seen.size).toBe(20);
});
