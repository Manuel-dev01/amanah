import "server-only";
import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { schema, type Db } from "@/lib/db";
import type { DisputeReason, Trade, User } from "@/lib/db/schema";
import { FEEDBACK_WINDOW_MS, feedbackOpen, getIntentByShortCode } from "@/lib/intents/service";
import { normalizeAmount } from "@/lib/money";
import { isPro } from "@/lib/payments/pro";
import { MIN_COUNTED_AMOUNT } from "@/lib/trust/engine";
import { problemState } from "@/lib/trust/problem";
import { MAX_PRAISE, type Praise } from "@/lib/trust/praise";
import { payoutOf, recomputeTrust } from "@/lib/trust/service";
import { listingsOf } from "@/lib/listings/service";
import { GONE } from "@/lib/users/gone";
import { giveBackOf, type GiveBack } from "./give-back";

const { trades, intents, users, ratings, disputes } = schema;

interface Statement {
  text: string;
  at: string;
}

export interface TradeDetail {
  id: string;
  /** Short enough for a link in a chat. */
  shortCode: string;
  role: "buyer" | "seller";
  counterparty: string | null;
  counterpartyLinked: boolean;
  amount: string;
  item: string | null;
  memo: string;
  txHash: string;
  settledAt: string;
  /** We know both people and they're not the same one, so it can go on a record. */
  counts: boolean;
  /** The buyer's wallet is linked. Without that the sale is shown separately. */
  buyerLinked: boolean;
  /** Amanah's own people are on one side, so it never counts. */
  team: boolean;
  /** Why this sale adds no buyer to the record, even if it arrived. */
  leftOut: "returned" | "small" | null;
  /** They paid their own request, so there is nobody to rate. */
  paidSelf: boolean;
  feedbackOpen: boolean;
  /** The last moment to answer or report. */
  feedbackUntil: string;
  /** What the buyer said. It decides what the seller's record shows. */
  buyerSaid: "good" | "problem" | null;
  myRating: "good" | "problem" | null;
  /** Phrases this buyer picked, and whether they may still pick. */
  praise: { picked: Praise[]; open: boolean } | null;
  /** What else the seller has on sale, for a buyer who was happy. */
  sellerShop: { things: number; canBePaid: boolean } | null;
  /** Whether this trade stands as a problem on the seller's record right now. */
  onRecord: boolean;
  /** Whether and how the seller gives the Pi back. Null when it's not about that. */
  giveBack: GiveBack | null;
  /**
   * The seller lets people check their record, and this buyer said it arrived.
   * `allowed` is whether others may look up this payment. Null for everyone else.
   */
  check: { allowed: boolean } | null;
  dispute: {
    status: "open" | "reviewing" | "resolved";
    withdrawn: boolean;
    reason: DisputeReason;
    openedByMe: boolean;
    /** What each side wrote. Null until they do, or once they delete their data. */
    mine: Statement | null;
    theirs: Statement | null;
    canRespond: boolean;
    /** Shown once the mediator has read both sides. */
    proposal: {
      /** Goes back with the answer, so nobody agrees to one they haven't seen. */
      key: string;
      outcome: "mine" | "theirs" | "shared";
      summary: Record<string, string>;
    } | null;
    myAnswer: boolean | null;
    theirAnswer: boolean | null;
    /** A fresh reading after a refusal. Either person can ask, once, if one of them has Pro. */
    secondLook: "closed" | "open" | "asked";
  } | null;
}

type Resolution = NonNullable<typeof disputes.$inferSelect.resolution>;

/** Changes whenever the suggestion could have. */
const suggestionKey = ({ createdAt, secondLookAt }: typeof disputes.$inferSelect) =>
  `${createdAt.getTime()}-${secondLookAt?.getTime() ?? 0}`;

const outcomeFor = (resolution: Resolution, isOpener: boolean) =>
  resolution === "mutual" || resolution === "withdrawn"
    ? "shared"
    : (resolution === "for_opener") === isOpener
      ? "mine"
      : "theirs";

export async function loadForParty(db: Db, tradeId: string, viewer: User) {
  const [row] = await db
    .select({ trade: trades, item: intents.item, shortCode: intents.shortCode })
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

/** The trade a short link means. Says nothing about who may see it. */
export async function tradeIdFor(db: Db, shortCode: string): Promise<string | null> {
  const intent = await getIntentByShortCode(db, shortCode);
  if (!intent) return null;
  const [trade] = await db
    .select({ id: trades.id })
    .from(trades)
    .where(eq(trades.intentId, intent.id));
  return trade?.id ?? null;
}

const refused = (dispute: typeof disputes.$inferSelect) =>
  dispute.status === "reviewing" &&
  dispute.proposal !== null &&
  (dispute.openerAccepts === false || dispute.responderAccepts === false);

const statement = (text: string | null, at: Date | null): Statement | null =>
  text && text !== GONE && at ? { text, at: at.toISOString() } : null;

export const leftOut = ({ trail, amount }: Pick<Trade, "trail" | "amount">) =>
  trail === "returned" ? "returned" : Number(amount) < MIN_COUNTED_AMOUNT ? "small" : null;

export async function tradeDetail(
  db: Db,
  tradeId: string,
  viewer: User,
  now = new Date(),
): Promise<TradeDetail> {
  const { trade, item, shortCode } = await loadForParty(db, tradeId, viewer);
  const role = trade.sellerId === viewer.id ? "seller" : "buyer";
  const otherId = role === "seller" ? trade.buyerId : trade.sellerId;
  const [other] = otherId ? await db.select().from(users).where(eq(users.id, otherId)) : [];
  const given = await db.select().from(ratings).where(eq(ratings.tradeId, trade.id));
  const [dispute = null] = await db.select().from(disputes).where(eq(disputes.tradeId, trade.id));
  const ratingBy = (id: string | null) => given.find((r) => r.raterId === id)?.value ?? null;
  const team = viewer.isTeam || Boolean(other?.isTeam);
  const openedByMe = dispute?.openedBy === viewer.id;
  const opening = dispute && statement(dispute.openerStatement, dispute.createdAt);
  const answer = dispute && statement(dispute.responderStatement, dispute.respondedAt);
  const onRecord =
    trade.buyerId !== null &&
    problemState({ buyerId: trade.buyerId, buyerRating: ratingBy(trade.buyerId), dispute }) !==
      null;
  const happyBuyer =
    role === "buyer" && !onRecord && otherId !== viewer.id && ratingBy(viewer.id) === "good";
  const troubled = onRecord || (dispute !== null && dispute.resolution !== "withdrawn");
  return {
    id: trade.id,
    shortCode,
    role,
    counterparty: other && !other.deletedAt ? other.username : null,
    counterpartyLinked: Boolean(other?.verifiedAt && other.walletAddress),
    amount: normalizeAmount(trade.amount),
    item,
    memo: trade.memo,
    txHash: trade.txHash,
    settledAt: trade.settledAt.toISOString(),
    counts: trade.buyerId !== null && otherId !== viewer.id && !team,
    buyerLinked: trade.buyerLinked,
    team,
    leftOut: leftOut(trade),
    paidSelf: otherId === viewer.id,
    feedbackOpen: otherId !== viewer.id && feedbackOpen(trade.settledAt, now),
    feedbackUntil: new Date(trade.settledAt.getTime() + FEEDBACK_WINDOW_MS).toISOString(),
    buyerSaid: ratingBy(trade.buyerId),
    myRating: ratingBy(viewer.id),
    praise:
      happyBuyer && !team && leftOut(trade) === null
        ? {
            picked: given.find((r) => r.raterId === viewer.id)?.praise ?? [],
            open: feedbackOpen(trade.settledAt, now),
          }
        : null,
    sellerShop:
      happyBuyer && other && !other.deletedAt && other.recordPublicAt
        ? {
            things: (await listingsOf(db, other.id)).length,
            canBePaid: payoutOf(other) !== null,
          }
        : null,
    onRecord,
    giveBack: giveBackOf(trade, { role, troubled }),
    check:
      happyBuyer && other?.checkableAt && other.recordPublicAt
        ? { allowed: trade.checkSalt !== null }
        : null,
    dispute: dispute
      ? {
          status: dispute.status,
          withdrawn: dispute.resolution === "withdrawn",
          reason: dispute.reason,
          openedByMe,
          mine: openedByMe ? opening : answer,
          theirs: openedByMe ? answer : opening,
          canRespond:
            !openedByMe && dispute.responderStatement === null && dispute.status !== "resolved",
          proposal: dispute.proposal
            ? {
                key: suggestionKey(dispute),
                outcome: outcomeFor(dispute.proposal, openedByMe),
                summary: dispute.aiSummary ?? {},
              }
            : null,
          myAnswer: openedByMe ? dispute.openerAccepts : dispute.responderAccepts,
          theirAnswer: openedByMe ? dispute.responderAccepts : dispute.openerAccepts,
          secondLook: dispute.secondLookAt
            ? "asked"
            : refused(dispute) && (isPro(viewer, now) || Boolean(other && isPro(other, now)))
              ? "open"
              : "closed",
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
  if (trade.buyerId === trade.sellerId) throw new ApiError("conflict", "own_request");
  if (!feedbackOpen(trade.settledAt, now)) throw new ApiError("conflict", "feedback_closed");
  if (value === "good") {
    // "It went well after all" also takes back this person's own report.
    const [dispute] = await db.select().from(disputes).where(eq(disputes.tradeId, tradeId));
    if (dispute?.openedBy === viewer.id && dispute.status !== "resolved") {
      await resolveDispute(db, tradeId, "withdrawn", now);
    }
  }
  const mine = and(eq(ratings.tradeId, tradeId), eq(ratings.raterId, viewer.id));
  const [before] = await db.select().from(ratings).where(mine);
  await db
    .insert(ratings)
    .values({ tradeId, raterId: viewer.id, value })
    .onConflictDoUpdate({
      target: [ratings.tradeId, ratings.raterId],
      // Kind words don't outlive a changed mind.
      set: { value, ...(value === "problem" && { praise: null }) },
    });
  await recomputeTrust(db, trade.sellerId, now);
  if (trade.buyerId === viewer.id && value === "good" && before?.value !== "good") {
    await db
      .insert(schema.notifications)
      .values({ userId: trade.sellerId, kind: "trade_arrived", payload: { tradeId } });
  }
}

/** A happy buyer adds up to two fixed phrases, or takes them back. */
export async function praiseTrade(
  db: Db,
  tradeId: string,
  viewer: User,
  praise: Praise[],
  now = new Date(),
) {
  const { trade } = await loadForParty(db, tradeId, viewer);
  if (trade.buyerId !== viewer.id) throw new ApiError("forbidden", "not_your_trade");
  if (!feedbackOpen(trade.settledAt, now)) throw new ApiError("conflict", "feedback_closed");
  const picked = [...new Set(praise)].slice(0, MAX_PRAISE);
  const [saved] = await db
    .update(ratings)
    .set({ praise: picked.length > 0 ? picked : null })
    .where(
      and(eq(ratings.tradeId, tradeId), eq(ratings.raterId, viewer.id), eq(ratings.value, "good")),
    )
    .returning();
  if (!saved) throw new ApiError("conflict", "say_it_arrived_first");
  await recomputeTrust(db, trade.sellerId, now);
}

export async function openDispute(
  db: Db,
  tradeId: string,
  viewer: User,
  report: { reason: DisputeReason; statement: string },
  now = new Date(),
) {
  const { trade } = await loadForParty(db, tradeId, viewer);
  if (trade.buyerId === trade.sellerId) throw new ApiError("conflict", "own_request");
  if (!feedbackOpen(trade.settledAt, now)) throw new ApiError("conflict", "feedback_closed");
  if (trade.buyerId === null) throw new ApiError("conflict", "no_counterparty");
  const fresh = {
    openedBy: viewer.id,
    status: "open" as const,
    reason: report.reason,
    openerStatement: report.statement,
    createdAt: now,
  };
  // Someone who took their report back can still change their mind.
  const [created] = await db
    .insert(disputes)
    .values({ tradeId, ...fresh })
    .onConflictDoUpdate({
      target: disputes.tradeId,
      set: {
        ...fresh,
        responderStatement: null,
        respondedAt: null,
        aiSummary: null,
        proposal: null,
        openerAccepts: null,
        responderAccepts: null,
        secondLookAt: null,
        resolution: null,
        resolvedAt: null,
      },
      setWhere: eq(disputes.resolution, "withdrawn"),
    })
    .returning();
  if (!created) throw new ApiError("conflict", "dispute_exists");
  const other = trade.buyerId === viewer.id ? trade.sellerId : trade.buyerId;
  await db
    .insert(schema.notifications)
    .values({ userId: other, kind: "dispute_opened", payload: { tradeId } });
  // It shows on the seller's record straight away, not once it's settled.
  await recomputeTrust(db, trade.sellerId, now);
}

export async function respondToDispute(
  db: Db,
  tradeId: string,
  viewer: User,
  statement: string,
  now = new Date(),
) {
  await loadForParty(db, tradeId, viewer);
  const [dispute] = await db.select().from(disputes).where(eq(disputes.tradeId, tradeId));
  if (!dispute) throw new ApiError("not_found", "dispute_not_found");
  if (dispute.openedBy === viewer.id) throw new ApiError("forbidden", "own_dispute");
  if (dispute.status === "resolved" || dispute.responderStatement !== null) {
    throw new ApiError("conflict", "already_responded");
  }
  const [answered] = await db
    .update(disputes)
    .set({ responderStatement: statement, respondedAt: now, status: "reviewing" })
    .where(
      and(
        eq(disputes.id, dispute.id),
        isNull(disputes.responderStatement),
        ne(disputes.status, "resolved"),
      ),
    )
    .returning();
  if (!answered) throw new ApiError("conflict", "already_responded");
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
  { accept, suggestion }: { accept: boolean; suggestion: string },
  now = new Date(),
) {
  await loadForParty(db, tradeId, viewer);
  const [dispute] = await db.select().from(disputes).where(eq(disputes.tradeId, tradeId));
  if (dispute?.status === "resolved") throw new ApiError("conflict", "dispute_closed");
  if (!dispute?.proposal || suggestionKey(dispute) !== suggestion) {
    throw new ApiError("conflict", "suggestion_changed");
  }
  const [updated] = await db
    .update(disputes)
    .set(dispute.openedBy === viewer.id ? { openerAccepts: accept } : { responderAccepts: accept })
    .where(
      and(
        eq(disputes.id, dispute.id),
        eq(disputes.status, "reviewing"),
        eq(disputes.proposal, dispute.proposal),
        dispute.secondLookAt ? isNotNull(disputes.secondLookAt) : isNull(disputes.secondLookAt),
      ),
    )
    .returning();
  if (!updated) throw new ApiError("conflict", "suggestion_changed");
  if (updated.openerAccepts && updated.responderAccepts) {
    await resolveDispute(db, tradeId, dispute.proposal, now);
  }
}

/**
 * Clears the refused suggestion so the mediator reads everything afresh. It
 * comes with Pro but serves both sides alike, and it can't favour whoever pays:
 * the readers never learn who has Pro or who asked.
 */
export async function askSecondLook(db: Db, tradeId: string, viewer: User, now = new Date()) {
  const { trade } = await loadForParty(db, tradeId, viewer);
  const parties = [trade.sellerId, trade.buyerId].filter((id): id is string => id !== null);
  const people = await db.select().from(users).where(inArray(users.id, parties));
  if (!people.some((person) => isPro(person, now))) throw new ApiError("forbidden", "pro_required");
  const [asked] = await db
    .update(disputes)
    .set({
      secondLookAt: now,
      proposal: null,
      aiSummary: null,
      openerAccepts: null,
      responderAccepts: null,
    })
    .where(
      and(
        eq(disputes.tradeId, tradeId),
        eq(disputes.status, "reviewing"),
        isNull(disputes.secondLookAt),
        isNotNull(disputes.proposal),
        or(eq(disputes.openerAccepts, false), eq(disputes.responderAccepts, false)),
      ),
    )
    .returning();
  if (!asked) throw new ApiError("conflict", "second_look_closed");
}

export async function withdrawDispute(db: Db, tradeId: string, viewer: User, now = new Date()) {
  await loadForParty(db, tradeId, viewer);
  const [dispute] = await db.select().from(disputes).where(eq(disputes.tradeId, tradeId));
  if (dispute?.openedBy !== viewer.id) throw new ApiError("forbidden", "not_your_dispute");
  await resolveDispute(db, tradeId, "withdrawn", now);
}
