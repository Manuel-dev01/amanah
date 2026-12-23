import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { normalizeAmount } from "@/lib/money";
import { recomputeTrust } from "@/lib/trust/service";

const { trades, intents, users, ratings, disputes } = schema;

/** Ratings and disputes both close 72 hours after settlement. */
export const FEEDBACK_WINDOW_MS = 72 * 60 * 60_000;

export interface TradeDetail {
  id: string;
  role: "buyer" | "seller";
  counterparty: string | null;
  amount: string;
  item: string | null;
  memo: string;
  txHash: string;
  settledAt: string;
  bothVerified: boolean;
  feedbackOpen: boolean;
  myRating: "good" | "problem" | null;
  dispute: {
    status: "open" | "reviewing" | "resolved";
    openedByMe: boolean;
    canRespond: boolean;
    /** Shown once the mediator has read both sides. */
    proposal: { outcome: "mine" | "theirs" | "shared"; summary: Record<string, string> } | null;
    myAnswer: boolean | null;
    theirAnswer: boolean | null;
  } | null;
}

type Resolution = NonNullable<typeof disputes.$inferSelect.resolution>;

const outcomeFor = (resolution: Resolution, isOpener: boolean) =>
  resolution === "mutual" || resolution === "withdrawn"
    ? "shared"
    : (resolution === "for_opener") === isOpener
      ? "mine"
      : "theirs";

async function loadForParty(db: Db, tradeId: string, viewer: User) {
  const [row] = await db
    .select({ trade: trades, item: intents.item })
    .from(trades)
    .innerJoin(intents, eq(intents.id, trades.intentId))
    .where(eq(trades.id, tradeId))
    .limit(1);
  // Strangers get the same answer as for a trade that doesn't exist.
  if (!row || (row.trade.buyerId !== viewer.id && row.trade.sellerId !== viewer.id)) {
    throw new ApiError("not_found", "trade_not_found");
  }
  return row;
}

const feedbackOpen = (settledAt: Date, now: Date) =>
  now.getTime() - settledAt.getTime() <= FEEDBACK_WINDOW_MS;

export async function tradeDetail(
  db: Db,
  tradeId: string,
  viewer: User,
  now = new Date(),
): Promise<TradeDetail> {
  const { trade, item } = await loadForParty(db, tradeId, viewer);
  const role = trade.sellerId === viewer.id ? "seller" : "buyer";
  const otherId = role === "seller" ? trade.buyerId : trade.sellerId;
  const [other] = otherId ? await db.select().from(users).where(eq(users.id, otherId)) : [];
  const given = await db.select().from(ratings).where(eq(ratings.tradeId, trade.id));
  const [dispute] = await db.select().from(disputes).where(eq(disputes.tradeId, trade.id));
  return {
    id: trade.id,
    role,
    counterparty: other && !other.deletedAt ? other.username : null,
    amount: normalizeAmount(trade.amount),
    item,
    memo: trade.memo,
    txHash: trade.txHash,
    settledAt: trade.settledAt.toISOString(),
    bothVerified: trade.bothVerified,
    feedbackOpen: feedbackOpen(trade.settledAt, now),
    myRating: given.find((r) => r.raterId === viewer.id)?.value ?? null,
    dispute: dispute
      ? {
          status: dispute.status,
          openedByMe: dispute.openedBy === viewer.id,
          canRespond:
            dispute.openedBy !== viewer.id &&
            dispute.responderStatement === null &&
            dispute.status !== "resolved",
          proposal: dispute.proposal
            ? {
                outcome: outcomeFor(dispute.proposal, dispute.openedBy === viewer.id),
                summary: dispute.aiSummary ?? {},
              }
            : null,
          myAnswer:
            dispute.openedBy === viewer.id ? dispute.openerAccepts : dispute.responderAccepts,
          theirAnswer:
            dispute.openedBy === viewer.id ? dispute.responderAccepts : dispute.openerAccepts,
        }
      : null,
  };
}

export async function rateTrade(
  db: Db,
  tradeId: string,
  viewer: User,
  value: "good" | "problem",
  now = new Date(),
) {
  const { trade } = await loadForParty(db, tradeId, viewer);
  if (!feedbackOpen(trade.settledAt, now)) throw new ApiError("conflict", "feedback_closed");
  await db
    .insert(ratings)
    .values({ tradeId, raterId: viewer.id, value })
    .onConflictDoUpdate({ target: [ratings.tradeId, ratings.raterId], set: { value } });
  await recomputeTrust(db, trade.sellerId, now);
}

export async function openDispute(
  db: Db,
  tradeId: string,
  viewer: User,
  statement: string,
  now = new Date(),
) {
  const { trade } = await loadForParty(db, tradeId, viewer);
  if (!feedbackOpen(trade.settledAt, now)) throw new ApiError("conflict", "feedback_closed");
  if (trade.buyerId === null || trade.buyerId === trade.sellerId) {
    throw new ApiError("conflict", "no_counterparty");
  }
  const [created] = await db
    .insert(disputes)
    .values({ tradeId, openedBy: viewer.id, openerStatement: statement })
    .onConflictDoNothing()
    .returning();
  if (!created) throw new ApiError("conflict", "dispute_exists");
  const other = trade.buyerId === viewer.id ? trade.sellerId : trade.buyerId;
  await db
    .insert(schema.notifications)
    .values({ userId: other, kind: "dispute_opened", payload: { tradeId } });
}

export async function respondToDispute(db: Db, tradeId: string, viewer: User, statement: string) {
  await loadForParty(db, tradeId, viewer);
  const [dispute] = await db.select().from(disputes).where(eq(disputes.tradeId, tradeId));
  if (!dispute) throw new ApiError("not_found", "dispute_not_found");
  if (dispute.openedBy === viewer.id) throw new ApiError("forbidden", "own_dispute");
  if (dispute.status === "resolved" || dispute.responderStatement !== null) {
    throw new ApiError("conflict", "already_responded");
  }
  await db
    .update(disputes)
    .set({ responderStatement: statement, status: "reviewing" })
    .where(eq(disputes.id, dispute.id));
}

/** Ends a dispute, updates the seller's record and tells both people. */
export async function resolveDispute(
  db: Db,
  tradeId: string,
  resolution: Resolution,
  now = new Date(),
) {
  const [resolved] = await db
    .update(disputes)
    .set({ status: "resolved", resolution, resolvedAt: now })
    .where(and(eq(disputes.tradeId, tradeId), ne(disputes.status, "resolved")))
    .returning();
  if (!resolved) throw new ApiError("conflict", "dispute_closed");
  const [trade] = await db.select().from(trades).where(eq(trades.id, tradeId));
  await db
    .insert(schema.notifications)
    .values(
      [trade.sellerId, trade.buyerId]
        .filter((id): id is string => id !== null)
        .map((userId) => ({ userId, kind: "dispute_resolved", payload: { tradeId } })),
    );
  await recomputeTrust(db, trade.sellerId, now);
}

/**
 * Accepting or refusing the mediator's suggestion. The AI never decides alone:
 * it is final only when both people accept. Otherwise a person reviews it.
 */
export async function answerProposal(
  db: Db,
  tradeId: string,
  viewer: User,
  accept: boolean,
  now = new Date(),
) {
  await loadForParty(db, tradeId, viewer);
  const [dispute] = await db.select().from(disputes).where(eq(disputes.tradeId, tradeId));
  if (!dispute?.proposal) throw new ApiError("not_found", "dispute_not_found");
  if (dispute.status === "resolved") throw new ApiError("conflict", "dispute_closed");
  const [updated] = await db
    .update(disputes)
    .set(dispute.openedBy === viewer.id ? { openerAccepts: accept } : { responderAccepts: accept })
    .where(eq(disputes.id, dispute.id))
    .returning();
  if (updated.openerAccepts && updated.responderAccepts) {
    await resolveDispute(db, tradeId, dispute.proposal, now);
  }
}

export async function withdrawDispute(db: Db, tradeId: string, viewer: User, now = new Date()) {
  await loadForParty(db, tradeId, viewer);
  const [dispute] = await db.select().from(disputes).where(eq(disputes.tradeId, tradeId));
  if (dispute?.openedBy !== viewer.id) throw new ApiError("forbidden", "not_your_dispute");
  await resolveDispute(db, tradeId, "withdrawn", now);
}
