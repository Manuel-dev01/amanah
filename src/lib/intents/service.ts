import "server-only";
import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { incomingPaymentsSince, type ChainPayment } from "@/lib/chain/horizon";
import { matchPayment } from "@/lib/chain/match";
import { schema, type Db } from "@/lib/db";
import type { Intent, Trade, User } from "@/lib/db/schema";
import { isPositiveAmount, normalizeAmount } from "@/lib/money";
import { PI_NETWORK } from "@/lib/pi/network";
import { problemState } from "@/lib/trust/problem";
import { accountsOf, recomputeAround } from "@/lib/trust/service";
import { memoFor, newIntentId, newShortCode } from "./codes";

const { intents, trades, users, notifications, ratings, disputes } = schema;

export const INTENT_TTL_MS = 60 * 60_000;
/** Keep watching after expiry: someone may already have sent the payment. */
export const LATE_PAYMENT_GRACE_MS = 48 * 60 * 60_000;
const MAX_OPEN_INTENTS = 50;
/** What one buyer can start with one seller, and altogether. */
const MAX_STARTED_WITH_SELLER = 5;
const MAX_STARTED = 20;

/**
 * Limits by whoever makes them, so that nobody can use up a seller's own. An
 * app with a key, the seller and each buyer all have their own allowance.
 */
async function assertRoom(db: Db, seller: User, creator: User, via: "app" | "api", now: Date) {
  const count = async (...conditions: Parameters<typeof and>) => {
    const [row] = await db
      .select({ open: sql<number>`count(*)::int` })
      .from(intents)
      .where(and(eq(intents.status, "open"), gt(intents.expiresAt, now), ...conditions));
    return row.open;
  };
  const forSeller = eq(intents.sellerId, seller.id);
  if (via === "app" && creator.id !== seller.id) {
    const mine = eq(intents.creatorId, creator.id);
    if (
      (await count(mine, forSeller)) >= MAX_STARTED_WITH_SELLER ||
      (await count(mine, ne(intents.sellerId, creator.id))) >= MAX_STARTED
    ) {
      throw new ApiError("conflict", "too_many_started");
    }
    return;
  }
  const own =
    via === "api"
      ? eq(intents.createdVia, "api")
      : and(
          eq(intents.createdVia, "app"),
          or(isNull(intents.creatorId), eq(intents.creatorId, seller.id)),
        );
  if ((await count(forSeller, own)) >= MAX_OPEN_INTENTS) {
    throw new ApiError("conflict", "too_many_open_requests");
  }
}

export async function createIntent(
  db: Db,
  seller: User,
  input: {
    amount: string;
    item?: string | null;
    via?: "app" | "api";
    /** Who makes it. The seller, unless a buyer started it from their page. */
    creator?: User;
  },
  now = new Date(),
): Promise<Intent> {
  const { creator = seller, via = "app" } = input;
  if (!isPositiveAmount(input.amount)) throw new ApiError("invalid_request", "invalid_amount");
  if (!seller.walletAddress) {
    const own = via === "app" && creator.id === seller.id;
    throw new ApiError("conflict", own ? "buyer_wallet_missing" : "seller_wallet_missing");
  }
  await assertRoom(db, seller, creator, via, now);

  for (let attempt = 0; attempt < 5; attempt++) {
    const [intent] = await db
      .insert(intents)
      .values({
        id: newIntentId(),
        shortCode: newShortCode(),
        network: PI_NETWORK,
        sellerId: seller.id,
        sellerWallet: seller.walletAddress,
        amount: normalizeAmount(input.amount),
        item: input.item?.trim() || null,
        createdVia: via,
        creatorId: via === "app" ? creator.id : null,
        createdAt: now,
        expiresAt: new Date(now.getTime() + INTENT_TTL_MS),
      })
      .onConflictDoNothing()
      .returning();
    if (intent) return intent;
  }
  throw new Error("Could not allocate a unique payment code");
}

/**
 * "Cancel" on the seller's screen: closes it for new buyers. It counts as run
 * out rather than cancelled, so a payment already on its way is still matched.
 */
export async function closeIntent(db: Db, intent: Intent, seller: User, now = new Date()) {
  if (intent.sellerId !== seller.id) throw new ApiError("not_found", "request_not_found");
  await db
    .update(intents)
    .set({ expiresAt: now })
    .where(
      and(
        eq(intents.id, intent.id),
        eq(intents.status, "open"),
        isNull(intents.underpaidAmount),
        gt(intents.expiresAt, now),
      ),
    );
}

export interface OpenRequest {
  id: string;
  amount: string;
  item: string | null;
  /** What has arrived so far, when it's less than asked. */
  received: string | null;
}

/** A seller's requests that still wait for a buyer, or for the rest of the Pi. */
export async function openRequests(db: Db, seller: User, now = new Date()): Promise<OpenRequest[]> {
  const rows = await db
    .select()
    .from(intents)
    .where(
      and(
        eq(intents.network, PI_NETWORK),
        eq(intents.sellerId, seller.id),
        eq(intents.status, "open"),
        or(
          and(gt(intents.expiresAt, now), eq(intents.creatorId, seller.id)),
          and(
            isNotNull(intents.underpaidAmount),
            gt(intents.expiresAt, new Date(now.getTime() - LATE_PAYMENT_GRACE_MS)),
          ),
        ),
      ),
    )
    .orderBy(desc(intents.createdAt))
    .limit(5);
  return rows.map((row) => ({
    id: row.id,
    amount: normalizeAmount(row.amount),
    item: row.item,
    received: row.underpaidAmount && normalizeAmount(row.underpaidAmount),
  }));
}

export async function getIntent(db: Db, id: string): Promise<Intent | null> {
  const [intent] = await db
    .select()
    .from(intents)
    .where(and(eq(intents.id, id), eq(intents.network, PI_NETWORK)))
    .limit(1);
  return intent ?? null;
}

/** Finds a request from the memo code someone typed by hand. */
export async function getIntentByShortCode(db: Db, shortCode: string): Promise<Intent | null> {
  const [intent] = await db
    .select()
    .from(intents)
    .where(and(eq(intents.shortCode, shortCode), eq(intents.network, PI_NETWORK)))
    .limit(1);
  return intent ?? null;
}

/** Status as people should see it: an open request past its time is expired. */
export function effectiveStatus(intent: Intent, now = new Date()): Intent["status"] {
  return intent.status === "open" && intent.expiresAt <= now ? "expired" : intent.status;
}

/**
 * Turns an on-chain payment into a trade. Safe to call twice for the same
 * payment: the intent row is locked, and tx_hash and intent_id are unique.
 *
 * The buyer is whoever's wallet paid according to the chain, never who the
 * client claims to be.
 */
export async function settleIntent(
  db: Db,
  intentId: string,
  payment: ChainPayment,
): Promise<Trade | null> {
  const trade = await db.transaction(async (tx) => {
    const [intent] = await tx.select().from(intents).where(eq(intents.id, intentId)).for("update");
    if (!intent || intent.status === "paid") return null;

    const [seller] = await tx.select().from(users).where(eq(users.id, intent.sellerId));
    const [buyer] = await tx.select().from(users).where(eq(users.walletAddress, payment.from));

    const [created] = await tx
      .insert(trades)
      .values({
        intentId: intent.id,
        network: intent.network,
        buyerId: buyer?.id ?? null,
        buyerWallet: payment.from,
        sellerId: intent.sellerId,
        amount: normalizeAmount(payment.amount),
        txHash: payment.txHash,
        ledger: payment.ledger,
        memo: memoFor(intent.shortCode),
        settledAt: payment.createdAt,
        bothVerified: Boolean(buyer?.verifiedAt && seller.verifiedAt && buyer.id !== seller.id),
      })
      .onConflictDoNothing()
      .returning();
    if (!created) return null;

    await tx
      .update(intents)
      .set({ status: "paid", underpaidAmount: null })
      .where(eq(intents.id, intent.id));

    const payload = {
      tradeId: created.id,
      amount: created.amount,
      item: intent.item ?? "",
    };
    await tx
      .insert(notifications)
      .values([
        { userId: intent.sellerId, kind: "trade_received", payload },
        ...(buyer && buyer.id !== seller.id
          ? [{ userId: buyer.id, kind: "trade_sent", payload }]
          : []),
      ]);
    return created;
  });

  if (trade) await recomputeAround(db, trade);
  return trade;
}

export type BuyerStage = NonNullable<Intent["buyerStage"]>;
/** The buyer's screen repeats itself well within this, so silence means gone. */
export const BUYER_STAGE_MS = 90_000;

/** A buyer opened the request, or went to their wallet. Changes nothing else. */
export async function noteBuyerStage(
  db: Db,
  intent: Intent,
  buyer: User | null,
  stage: BuyerStage,
  now = new Date(),
) {
  if (buyer?.id === intent.sellerId) return;
  await db
    .update(intents)
    .set({ buyerStage: stage, buyerStageAt: now, buyerId: buyer?.id ?? null })
    .where(and(eq(intents.id, intent.id), eq(intents.status, "open")));
}

/** Whether this buyer had already joined the seller's record before this trade. */
export async function paidBefore(db: Db, trade: Trade): Promise<boolean> {
  if (!trade.buyerId) return false;
  const buyer = await accountsOf(db, trade.buyerId);
  const [earlier] = await db
    .select({ id: trades.id })
    .from(trades)
    .where(
      and(
        eq(trades.network, trade.network),
        eq(trades.sellerId, trade.sellerId),
        inArray(trades.buyerId, buyer),
        eq(trades.bothVerified, true),
        ne(trades.id, trade.id),
        lt(trades.settledAt, trade.settledAt),
      ),
    )
    .limit(1);
  return earlier !== undefined;
}

type FetchPayments = (account: string, since: Date) => Promise<ChainPayment[]>;

/**
 * Checks the chain for a set of requests, with one lookup per seller wallet.
 * `until` stops new lookups at that time, for jobs that must not run too long.
 */
export async function checkIntents(
  db: Db,
  open: Intent[],
  fetchPayments: FetchPayments = incomingPaymentsSince,
  { atOnce = 1, until = Infinity }: { atOnce?: number; until?: number } = {},
): Promise<{ settled: Trade[]; failedWallets: number; skippedWallets: number }> {
  const waiting = [...Map.groupBy(open, (intent) => intent.sellerWallet)];
  const settled: Trade[] = [];
  let failedWallets = 0;

  const checkWallet = async (wallet: string, group: Intent[]) => {
    const oldest = Math.min(...group.map((i) => i.createdAt.getTime()));
    let payments: ChainPayment[];
    try {
      payments = await fetchPayments(wallet, new Date(oldest - 60_000));
    } catch (error) {
      // One unreachable lookup must not stop the other sellers' payments.
      console.error("[watch] horizon lookup failed", error);
      failedWallets++;
      return;
    }
    for (const intent of group) {
      try {
        const match = matchPayment(intent, payments);
        if (match.kind === "settled") {
          const trade = await settleIntent(db, intent.id, match.payment);
          if (trade) settled.push(trade);
        } else if (
          match.kind === "underpaid" &&
          (!intent.underpaidAmount || normalizeAmount(intent.underpaidAmount) !== match.received)
        ) {
          await db
            .update(intents)
            .set({ underpaidAmount: match.received })
            .where(and(eq(intents.id, intent.id), eq(intents.status, "open")));
        }
      } catch (error) {
        // Nor may one bad request stop the others. The next look tries again.
        console.error(`[watch] could not settle ${intent.id}`, error);
      }
    }
  };
  const worker = async () => {
    while (Date.now() < until) {
      const next = waiting.pop();
      if (!next) return;
      await checkWallet(...next);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return { settled, failedWallets, skippedWallets: waiting.length };
}

/** Everything still worth watching: open, or expired within the grace period. */
export async function watchableIntents(
  db: Db,
  {
    sellerId,
    now = new Date(),
    limit = 500,
  }: { sellerId?: string; now?: Date; limit?: number } = {},
): Promise<Intent[]> {
  return db
    .select()
    .from(intents)
    .where(
      and(
        eq(intents.network, PI_NETWORK),
        sellerId ? eq(intents.sellerId, sellerId) : undefined,
        inArray(intents.status, ["open", "expired"]),
        gt(intents.expiresAt, new Date(now.getTime() - LATE_PAYMENT_GRACE_MS)),
      ),
    )
    .orderBy(intents.createdAt)
    .limit(limit);
}

export interface TradeListItem {
  id: string;
  role: "buyer" | "seller";
  counterparty: string | null;
  amount: string;
  item: string | null;
  settledAt: string;
  /** "rate" while this person can still say how it went. Null when nothing's to say. */
  status: "rate" | "good" | "problem" | null;
}

/** Ratings and reports both close 72 hours after settlement. */
export const FEEDBACK_WINDOW_MS = 72 * 60 * 60_000;
export const feedbackOpen = (settledAt: Date, now: Date) =>
  now.getTime() - settledAt.getTime() <= FEEDBACK_WINDOW_MS;

export async function recentTrades(
  db: Db,
  userId: string,
  { limit = 20, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<TradeListItem[]> {
  const rows = await db
    .select({ trade: trades, item: intents.item, dispute: disputes })
    .from(trades)
    .innerJoin(intents, eq(intents.id, trades.intentId))
    .leftJoin(disputes, eq(disputes.tradeId, trades.id))
    .where(
      and(
        eq(trades.network, PI_NETWORK),
        or(eq(trades.sellerId, userId), eq(trades.buyerId, userId)),
      ),
    )
    .orderBy(sql`${trades.settledAt} desc`)
    .limit(limit);
  const given = rows.length
    ? await db
        .select()
        .from(ratings)
        .where(
          inArray(
            ratings.tradeId,
            rows.map(({ trade }) => trade.id),
          ),
        )
    : [];
  const ratingBy = (tradeId: string, raterId: string | null) =>
    given.find((r) => r.tradeId === tradeId && r.raterId === raterId)?.value ?? null;
  const others = new Set(
    rows.map(({ trade }) => (trade.sellerId === userId ? trade.buyerId : trade.sellerId)),
  );
  const ids = [...others].filter((id): id is string => id !== null);
  const names = ids.length
    ? await db
        .select({ id: users.id, username: users.username, deletedAt: users.deletedAt })
        .from(users)
        .where(inArray(users.id, ids))
    : [];
  const nameOf = new Map(names.map((n) => [n.id, n.deletedAt ? null : n.username]));
  return rows.map(({ trade, item, dispute }) => {
    const role = trade.sellerId === userId ? "seller" : "buyer";
    const other = role === "seller" ? trade.buyerId : trade.sellerId;
    const buyerRating = ratingBy(trade.id, trade.buyerId);
    const problem = problemState({ buyerId: trade.buyerId, buyerRating, dispute }) !== null;
    const mine = role === "buyer" ? buyerRating : ratingBy(trade.id, userId);
    const canRate = other !== null && other !== userId && feedbackOpen(trade.settledAt, now);
    const said = mine ?? (role === "seller" ? buyerRating : null);
    const status = problem ? "problem" : (said ?? (canRate ? "rate" : null));
    return {
      id: trade.id,
      role,
      counterparty: other ? (nameOf.get(other) ?? null) : null,
      amount: normalizeAmount(trade.amount),
      item,
      settledAt: trade.settledAt.toISOString(),
      status,
    };
  });
}
