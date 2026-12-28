import "server-only";
import { after } from "next/server";
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  notLike,
  or,
  sql,
} from "drizzle-orm";
import { readHistory } from "@/lib/chain/horizon";
import { followTrail, TRAIL_DAYS } from "@/lib/chain/trail";
import { schema, type Db } from "@/lib/db";
import { PI_NETWORK } from "@/lib/pi/network";
import { hadProblem, noteGivenBack } from "@/lib/trades/give-back";
import { GONE } from "@/lib/users/gone";
import { recomputeTrust } from "./service";

const { trades, intents } = schema;
const DAY_MS = 86_400_000;
/** The Pi can go back weeks later, so each sale is looked at again every day. */
const AGAIN_MS = 20 * 60 * 60_000;

/** Two pages of 200 are more than almost anyone gets in two months. */
const read = (wallet: string, since: Date) =>
  readHistory(wallet, since, { pageSize: 200, pages: 2 });

/**
 * Looks on the blockchain whether the Pi of these sales went back, and brings
 * the records of their sellers up to date. Without `ids`, every sale that is due.
 */
export async function checkTrails(
  db: Db,
  {
    ids,
    now = new Date(),
    until = Infinity,
    history = read,
  }: { ids?: string[]; now?: Date; until?: number; history?: typeof read } = {},
): Promise<{ checked: number; returned: number }> {
  if (ids?.length === 0) return { checked: 0, returned: 0 };
  const due = await db
    .select({ trade: trades, sellerWallet: intents.sellerWallet })
    .from(trades)
    .innerJoin(intents, eq(intents.id, trades.intentId))
    .where(
      and(
        eq(trades.network, PI_NETWORK),
        ids ? inArray(trades.id, ids) : undefined,
        isNotNull(trades.buyerId),
        ne(trades.buyerId, trades.sellerId),
        // Nothing to look up once either of them deleted their data.
        notLike(trades.buyerWallet, `${GONE}%`),
        ne(intents.sellerWallet, GONE),
        or(isNull(trades.trail), ne(trades.trail, "returned")),
        ids
          ? undefined
          : or(
              isNull(trades.trailCheckedAt),
              and(
                gt(trades.settledAt, new Date(now.getTime() - (TRAIL_DAYS + 1) * DAY_MS)),
                lt(trades.trailCheckedAt, new Date(now.getTime() - AGAIN_MS)),
              ),
            ),
      ),
    )
    .orderBy(sql`${trades.trailCheckedAt} asc nulls first`, asc(trades.settledAt))
    .limit(2000);

  const sellers = new Set<string>();
  let checked = 0;
  for (const { trade, sellerWallet } of due) {
    if (Date.now() >= until) break;
    try {
      const { trail, txHash, givenBack } = await followTrail({ ...trade, sellerWallet }, history);
      if (givenBack && (await hadProblem(db, trade.id))) await noteGivenBack(db, trade, givenBack);
      await db
        .update(trades)
        .set({ trail, trailTx: txHash, trailCheckedAt: now })
        .where(eq(trades.id, trade.id));
      if (trail === "returned") sellers.add(trade.sellerId);
      checked++;
    } catch (error) {
      // Looked at again on the next run. Until then the sale counts.
      console.warn("[trail] could not follow a payment", error);
    }
  }
  for (const id of sellers) await recomputeTrust(db, id);
  return { checked, returned: sellers.size };
}

/** After the answer has gone out: nobody waits for this. */
export function checkTrailsSoon(db: Db, ids: string[]) {
  if (ids.length === 0) return;
  after(() =>
    checkTrails(db, { ids }).catch((error) => console.error("[trail] not checked", error)),
  );
}
