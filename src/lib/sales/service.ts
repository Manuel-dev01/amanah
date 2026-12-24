import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { fromStroops, toStroops } from "@/lib/money";
import { PI_NETWORK } from "@/lib/pi/network";

const { trades, intents } = schema;
const DAY = 86_400_000;
export const SALES_DAYS = 30;

export interface SalesPeriod {
  received: string;
  sales: number;
  /** Different people: by account, or by wallet if they have none. */
  buyers: number;
}
export interface SalesNumbers {
  now: SalesPeriod;
  /** The 30 days before that. */
  before: SalesPeriod;
  /** Buyers in this period who have paid this seller more than once in a year. */
  cameBack: number;
  best: { item: string; sales: number; received: string }[];
}

/** What a shop earned, for its owner only. */
export async function salesNumbers(db: Db, seller: User, now = new Date()): Promise<SalesNumbers> {
  const rows = await db
    .select({
      amount: trades.amount,
      wallet: sql<string>`coalesce(${trades.buyerId}::text, ${trades.buyerWallet})`,
      settledAt: trades.settledAt,
      item: intents.item,
    })
    .from(trades)
    .innerJoin(intents, eq(intents.id, trades.intentId))
    .where(
      and(
        eq(trades.sellerId, seller.id),
        eq(trades.network, PI_NETWORK),
        gt(trades.settledAt, new Date(now.getTime() - 365 * DAY)),
      ),
    );
  const start = now.getTime() - SALES_DAYS * DAY;
  const total = (list: typeof rows) =>
    fromStroops(list.reduce((sum, row) => sum + toStroops(row.amount), 0n));
  const period = (list: typeof rows): SalesPeriod => ({
    received: total(list),
    sales: list.length,
    buyers: new Set(list.map((row) => row.wallet)).size,
  });

  const recent = rows.filter((row) => row.settledAt.getTime() >= start);
  const older = rows.filter((row) => row.settledAt.getTime() < start);
  const byBuyer = Map.groupBy(rows, (row) => row.wallet);
  const cameBack = [...new Set(recent.map((row) => row.wallet))].filter(
    (wallet) => byBuyer.get(wallet)!.length > 1,
  ).length;
  const named = recent.filter((row) => row.item);
  const best = [...Map.groupBy(named, (row) => row.item!.trim().toLowerCase()).values()]
    .map((list) => ({ item: list[0].item!, sales: list.length, received: total(list) }))
    .sort((a, b) => b.sales - a.sales || Number(b.received) - Number(a.received))
    .slice(0, 5);
  return {
    now: period(recent),
    before: period(older.filter((row) => row.settledAt.getTime() >= start - SALES_DAYS * DAY)),
    cameBack,
    best,
  };
}
