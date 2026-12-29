import "server-only";
import { and, eq } from "drizzle-orm";
import { withinLimit } from "@/lib/api/rate-limit";
import { schema, type Db } from "@/lib/db";
import type { Intent, Trade, User } from "@/lib/db/schema";
import { normalizeAmount } from "@/lib/money";
import { publicTrust, type PublicTrust } from "@/lib/trust/service";
import { leftOut } from "@/lib/trades/service";
import { memoFor } from "./codes";
import {
  alreadyOnRecord,
  BUYER_STAGE_MS,
  checkIntents,
  effectiveStatus,
  getIntent,
  type BuyerStage,
} from "./service";

const { users, trades, ratings, disputes } = schema;

/** What anyone holding the QR code may see. */
export interface IntentView {
  id: string;
  status: Intent["status"];
  amount: string;
  /** What to send by hand: the amount with an uneven part that names this request. */
  payAmount: string | null;
  item: string | null;
  memo: string;
  sellerWallet: string;
  /** What has arrived so far, when it's less than asked. */
  underpaidAmount: string | null;
  /**
   * A payment from a wallet the buyer typed in, waiting for the seller to say
   * whether it's theirs. Only for the two of them.
   */
  offered: { txHash: string; from: string; at: string; buyer: string | null } | null;
  /** The seller said a payment isn't this buyer's. Only for the two of them. */
  offerRefused: boolean;
  expiresAt: string;
  seller: PublicTrust;
  /** A buyer has this request open right now. Named only to the seller. */
  buyer: { stage: BuyerStage; name: string | null } | null;
  /** Another signed-in buyer took this on, so the viewer mustn't pay it too. */
  taken: boolean;
  /** Only for the two people in the trade. */
  trade: {
    id: string;
    shortCode: string;
    buyer: string | null;
    /** What the buyer answered to "Did it arrive?". */
    buyerSaid: "good" | "problem" | null;
    /** We know both people, so the buyer can say how it went. */
    counted: boolean;
    /** The buyer's wallet is linked, so their word adds to the main number. */
    linked: boolean;
    /** Why it adds no buyer, even if it arrived. */
    leftOut: "returned" | "small" | null;
    repeat: boolean;
  } | null;
}

export async function viewIntent(
  db: Db,
  intent: Intent,
  { viewer = null, now = new Date() }: { viewer?: User | null; now?: Date } = {},
): Promise<IntentView> {
  const [seller] = await db.select().from(users).where(eq(users.id, intent.sellerId));
  const isSeller = viewer?.id === seller.id;
  const isParty = viewer !== null && (isSeller || intent.claimedBy === viewer.id);
  const watching =
    intent.status === "open" &&
    intent.buyerStage !== null &&
    intent.buyerStageAt !== null &&
    now.getTime() - intent.buyerStageAt.getTime() < BUYER_STAGE_MS;
  return {
    id: intent.id,
    status: effectiveStatus(intent, now),
    amount: normalizeAmount(intent.amount),
    payAmount: intent.payAmount && normalizeAmount(intent.payAmount),
    item: intent.item,
    memo: memoFor(intent.shortCode),
    sellerWallet: intent.sellerWallet,
    underpaidAmount: intent.underpaidAmount ? normalizeAmount(intent.underpaidAmount) : null,
    offered:
      isParty && intent.offered && intent.status !== "paid"
        ? {
            txHash: intent.offered.txHash,
            from: intent.offered.from,
            at: intent.offered.at,
            buyer: await usernameOf(db, intent.claimedBy),
          }
        : null,
    offerRefused: isParty && intent.status !== "paid" && intent.offerRefused !== null,
    expiresAt: intent.expiresAt.toISOString(),
    seller: await publicTrust(db, seller),
    buyer: watching
      ? {
          stage: intent.buyerStage!,
          name: isSeller ? await usernameOf(db, intent.buyerId) : null,
        }
      : null,
    taken: Boolean(viewer && !isSeller && intent.claimedBy && intent.claimedBy !== viewer.id),
    trade: intent.status === "paid" && viewer ? await tradeFor(db, intent, viewer) : null,
  };
}

async function usernameOf(db: Db, id: string | null): Promise<string | null> {
  if (!id) return null;
  const [user] = await db.select().from(users).where(eq(users.id, id));
  return user && !user.deletedAt ? user.username : null;
}

async function buyerSaid(db: Db, { id, buyerId }: Trade): Promise<"good" | "problem" | null> {
  if (!buyerId) return null;
  const [answer] = await db
    .select()
    .from(ratings)
    .where(and(eq(ratings.tradeId, id), eq(ratings.raterId, buyerId)));
  if (answer) return answer.value;
  // A written report says so too, without the short answer.
  const [report] = await db
    .select()
    .from(disputes)
    .where(and(eq(disputes.tradeId, id), eq(disputes.openedBy, buyerId)));
  return report && report.resolution !== "withdrawn" ? "problem" : null;
}

async function tradeFor(db: Db, intent: Intent, viewer: User): Promise<IntentView["trade"]> {
  const [trade] = await db.select().from(trades).where(eq(trades.intentId, intent.id));
  if (!trade || (trade.sellerId !== viewer.id && trade.buyerId !== viewer.id)) return null;
  return {
    id: trade.id,
    shortCode: intent.shortCode,
    buyerSaid: await buyerSaid(db, trade),
    buyer: await usernameOf(db, trade.buyerId),
    counted: trade.buyerId !== null && trade.buyerId !== trade.sellerId,
    linked: trade.buyerLinked,
    leftOut: leftOut(trade),
    repeat: await alreadyOnRecord(db, trade),
  };
}

/**
 * Looks at the chain when someone is watching an unpaid request, at most once
 * every three seconds per request however many people poll. This is what makes
 * settlement feel instant without a server that runs around the clock.
 */
export async function refreshIntent(db: Db, id: string): Promise<Intent | null> {
  const intent = await getIntent(db, id);
  if (!intent || intent.status === "paid" || intent.status === "cancelled") return intent;
  if (await withinLimit(`check:${id}`, 1, 3)) {
    await checkIntents(db, [intent]);
    return getIntent(db, id);
  }
  return intent;
}
