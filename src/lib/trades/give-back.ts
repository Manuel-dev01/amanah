import "server-only";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { isWholeSum } from "@/lib/chain/trail";
import { readHistory, type ChainPayment } from "@/lib/chain/horizon";
import { schema, type Db } from "@/lib/db";
import type { Trade, User } from "@/lib/db/schema";
import { freeAmount, usedPayments } from "@/lib/intents/service";
import { normalizeAmount, toStroops } from "@/lib/money";
import { PI_NETWORK } from "@/lib/pi/network";
import { recomputeTrust } from "@/lib/trust/service";
import { GONE } from "@/lib/users/gone";

const { trades, intents, notifications, ratings, disputes, users } = schema;

/**
 * "Pi given back". Amanah never holds Pi, so it can't refund anyone. A seller
 * can: they send it from their own wallet, and the blockchain proves it. The
 * problem stays on their record, with the words that they gave the Pi back.
 */
export interface GiveBack {
  /**
   * open: the seller can offer it. asked: the buyer hasn't said yet whether the
   * wallet is theirs. elsewhere: it isn't. ready: the seller can send. done: it came.
   */
  state: "open" | "asked" | "elsewhere" | "ready" | "done";
  /** Exactly what the seller sends. */
  amount: string | null;
  /** Where to. Only for the buyer, and for the seller once it's safe to send. */
  wallet: string | null;
  at: string | null;
}

/** Null when there is nothing to give back, or nobody to give it to. */
export function giveBackOf(
  trade: Trade,
  { role, troubled }: { role: "buyer" | "seller"; troubled: boolean },
): GiveBack | null {
  const amount = trade.giveBackAmount && normalizeAmount(trade.giveBackAmount);
  if (trade.givenBackAt) {
    return { state: "done", amount, wallet: null, at: trade.givenBackAt.toISOString() };
  }
  if (!trade.buyerId || trade.buyerId === trade.sellerId || !troubled) return null;
  if (trade.buyerWallet.startsWith(GONE)) return null;
  if (!trade.giveBackAskedAt) {
    return role === "seller" ? { state: "open", amount: null, wallet: null, at: null } : null;
  }
  const state = trade.giveBackOk === null ? "asked" : trade.giveBackOk ? "ready" : "elsewhere";
  const wallet = role === "buyer" || state === "ready" ? trade.buyerWallet : null;
  return { state, amount, wallet, at: null };
}

/** The seller wants to give it back. A buyer who proved their wallet needn't be asked. */
export async function offerGiveBack(db: Db, trade: Trade, viewer: User, now = new Date()) {
  if (trade.sellerId !== viewer.id) throw new ApiError("forbidden", "not_your_trade");
  await db.transaction(async (tx) => {
    // `buyerLinked` isn't enough: it's also true for the exact amount from an exchange.
    const [owner] = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.id, trade.buyerId ?? trade.sellerId),
          eq(users.walletAddress, trade.buyerWallet),
          isNotNull(users.verifiedAt),
        ),
      );
    const amount = await freeAmount(tx, trade.buyerWallet, normalizeAmount(trade.amount), now);
    if (!amount) throw new ApiError("conflict", "too_many_requests_open");
    const [offered] = await tx
      .update(trades)
      .set({
        giveBackAmount: amount,
        giveBackAskedAt: now,
        giveBackOk: owner ? true : null,
      })
      .where(and(eq(trades.id, trade.id), isNull(trades.giveBackAskedAt)))
      .returning();
    if (offered && !owner && trade.buyerId) {
      await tx.insert(notifications).values({
        userId: trade.buyerId,
        kind: "trade_give_back",
        payload: { tradeId: trade.id },
      });
    }
  });
}

/** The buyer says whether they can still open the wallet they paid from. */
export async function confirmGiveBack(db: Db, trade: Trade, viewer: User, mine: boolean) {
  if (trade.buyerId !== viewer.id) throw new ApiError("forbidden", "not_your_trade");
  const [answered] = await db
    .update(trades)
    .set({ giveBackOk: mine })
    .where(
      and(
        eq(trades.id, trade.id),
        isNotNull(trades.giveBackAskedAt),
        isNull(trades.givenBackAt),
        // Once they said yes, the seller may already be sending.
        or(isNull(trades.giveBackOk), eq(trades.giveBackOk, false)),
      ),
    )
    .returning();
  if (answered && mine) {
    await db.insert(notifications).values({
      userId: trade.sellerId,
      kind: "trade_give_back_ready",
      payload: { tradeId: trade.id },
    });
  }
}

/** Whether anyone reported a problem with it that hasn't been taken back. */
export async function hadProblem(db: Db, tradeId: string): Promise<boolean> {
  const [rated] = await db
    .select({ id: ratings.tradeId })
    .from(ratings)
    .innerJoin(trades, and(eq(trades.id, ratings.tradeId), eq(trades.buyerId, ratings.raterId)))
    .where(and(eq(ratings.tradeId, tradeId), eq(ratings.value, "problem")));
  if (rated) return true;
  const [dispute] = await db.select().from(disputes).where(eq(disputes.tradeId, tradeId));
  return dispute !== undefined && dispute.resolution !== "withdrawn";
}

/** Notes the payment that brought the Pi back. False when it stands for something else. */
export async function noteGivenBack(
  db: Db,
  trade: Pick<Trade, "id" | "buyerId" | "sellerId" | "amount">,
  { txHash, amount, createdAt }: Pick<ChainPayment, "txHash" | "amount" | "createdAt">,
): Promise<boolean> {
  if ((await usedPayments(db, [txHash])).size > 0) return false;
  const [noted] = await db
    .update(trades)
    .set({
      givenBackTx: txHash,
      givenBackAt: createdAt,
      giveBackAmount: amount,
      // The Pi went back, so this sale can't add a buyer either.
      trail: "returned",
      trailTx: txHash,
    })
    .where(
      and(
        eq(trades.id, trade.id),
        isNull(trades.givenBackAt),
        sql`not exists (select 1 from ${trades} other where other.given_back_tx = ${txHash})`,
      ),
    )
    .returning();
  if (!noted) return false;
  if (trade.buyerId) {
    await db.insert(notifications).values({
      userId: trade.buyerId,
      kind: "trade_given_back",
      payload: { tradeId: trade.id, amount },
    });
  }
  await recomputeTrust(db, trade.sellerId);
  return true;
}

/**
 * Looks on the blockchain for Pi that sellers are giving back: the exact uneven
 * amount from any wallet, or at least the whole price from the seller's own.
 */
export async function checkGiveBacks(
  db: Db,
  {
    ids,
    until = Infinity,
    history = readHistory,
  }: {
    ids?: string[];
    until?: number;
    history?: (wallet: string, since: Date) => Promise<{ payments: ChainPayment[] }>;
  } = {},
): Promise<number> {
  const open = await db
    .select({ trade: trades, sellerWallet: intents.sellerWallet })
    .from(trades)
    .innerJoin(intents, eq(intents.id, trades.intentId))
    .where(
      and(
        eq(trades.network, PI_NETWORK),
        ids ? inArray(trades.id, ids) : undefined,
        eq(trades.giveBackOk, true),
        isNull(trades.givenBackAt),
      ),
    )
    .limit(500);
  let found = 0;
  for (const { trade, sellerWallet } of open) {
    if (Date.now() >= until) break;
    if (!trade.giveBackAskedAt || !trade.giveBackAmount) continue;
    if (trade.buyerWallet.startsWith(GONE)) continue;
    try {
      const since = new Date(trade.giveBackAskedAt.getTime() - 60_000);
      const { payments } = await history(trade.buyerWallet, since);
      const exact = toStroops(trade.giveBackAmount);
      const matches = payments.filter(
        ({ from, amount }) =>
          toStroops(amount) === exact ||
          (from === sellerWallet && isWholeSum(amount, trade.amount)),
      );
      const used = await usedPayments(
        db,
        matches.map(({ txHash }) => txHash),
      );
      const payment = matches.find(({ txHash }) => !used.has(txHash));
      if (payment && (await noteGivenBack(db, trade, payment))) found++;
    } catch (error) {
      if (ids) throw error;
      console.warn("[give-back] could not look for a payment", error);
    }
  }
  return found;
}
