import "server-only";
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { incomingPaymentsSince, type ChainPayment } from "@/lib/chain/horizon";
import { matchPayment } from "@/lib/chain/match";
import { schema, type Db } from "@/lib/db";
import type { Intent, Trade, User } from "@/lib/db/schema";
import { findBanned } from "@/lib/listings/banned";
import { fromStroops, isPositiveAmount, normalizeAmount, toStroops } from "@/lib/money";
import { PI_NETWORK } from "@/lib/pi/network";
import { MIN_COUNTED_AMOUNT } from "@/lib/trust/engine";
import { problemState } from "@/lib/trust/problem";
import { accountsOf, payoutOf, recomputeAround, recomputeTrust } from "@/lib/trust/service";
import { memoFor, newIntentId, newShortCode, shortCodeFromMemo } from "./codes";

const { intents, trades, users, notifications, ratings, disputes } = schema;

export const INTENT_TTL_MS = 60 * 60_000;
/** A request sent as a link: the buyer may read their messages tomorrow. */
export const LINK_TTL_MS = 72 * 60 * 60_000;
/** Keep watching after expiry: someone may already have sent the payment. */
export const LATE_PAYMENT_GRACE_MS = 48 * 60 * 60_000;
const MAX_OPEN_INTENTS = 50;
/** What one buyer can start with one seller, and altogether. */
const MAX_STARTED_WITH_SELLER = 5;
const MAX_STARTED = 20;
/** Each request keeps its uneven amount for two days, and there are about 90. */
const MAX_STARTED_LATELY = 15;
/** Less than this can't add a buyer, so it could only be used to annoy a seller. */
export const MIN_STARTED_AMOUNT = "0.1";

/**
 * Limits by whoever makes them, so that nobody can use up a seller's own. An
 * app with a key, the seller and each buyer all have their own allowance.
 */
async function assertRoom(db: Db, seller: User, creator: User, via: "app" | "api", now: Date) {
  const count = async (...conditions: Parameters<typeof and>) => {
    const [row] = await db
      .select({ found: sql<number>`count(*)::int` })
      .from(intents)
      .where(and(...conditions));
    return row.found;
  };
  const open = and(eq(intents.status, "open"), gt(intents.expiresAt, now));
  const lately = and(
    inArray(intents.status, ["open", "expired"]),
    gt(intents.expiresAt, new Date(now.getTime() - LATE_PAYMENT_GRACE_MS)),
  );
  const forSeller = eq(intents.sellerId, seller.id);
  if (via === "app" && creator.id !== seller.id) {
    const mine = eq(intents.creatorId, creator.id);
    if (
      (await count(open, mine, forSeller)) >= MAX_STARTED_WITH_SELLER ||
      (await count(lately, mine, forSeller)) >= MAX_STARTED_LATELY ||
      (await count(open, mine, ne(intents.sellerId, creator.id))) >= MAX_STARTED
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
  if ((await count(open, forSeller, own)) >= MAX_OPEN_INTENTS) {
    throw new ApiError("conflict", "too_many_open_requests");
  }
}

/** One ten-thousandth of a Pi, the smallest step people are asked to type. */
const STEP = 1000n;
const STEPS = 99n;

/**
 * Adds up to 0.0099 Pi, so that no two requests to one wallet ask for the same
 * sum while either can still be paid. Never lands on a round number, which
 * someone might send for another reason.
 */
export function unevenAmount(
  asked: string,
  taken: ReadonlySet<string>,
  random = Math.random,
): string | null {
  const free: string[] = [];
  for (let step = 1n; step <= STEPS; step++) {
    const sum = toStroops(asked) + step * STEP;
    if ((sum / STEP) % 10n === 0n) continue;
    const amount = fromStroops(sum);
    if (!taken.has(amount)) free.push(amount);
  }
  return free[Math.floor(random() * free.length)] ?? null;
}

/** An uneven amount that nothing else on its way to this wallet has. */
export async function freeAmount(tx: Pick<Db, "select">, wallet: string, asked: string, now: Date) {
  const rows = await tx
    .select({ amount: intents.payAmount })
    .from(intents)
    .where(
      and(
        eq(intents.sellerWallet, wallet),
        isNotNull(intents.payAmount),
        gt(intents.expiresAt, new Date(now.getTime() - LATE_PAYMENT_GRACE_MS)),
      ),
    );
  const coming = await tx
    .select({ amount: trades.giveBackAmount })
    .from(trades)
    .where(
      and(
        eq(trades.buyerWallet, wallet),
        isNotNull(trades.giveBackAmount),
        isNull(trades.givenBackAt),
      ),
    );
  const taken = [...rows, ...coming].map(({ amount }) => normalizeAmount(amount!));
  return unevenAmount(asked, new Set(taken));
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
  const wallet = payoutOf(seller);
  if (!wallet) {
    const own = via === "app" && creator.id === seller.id;
    throw new ApiError("conflict", own ? "buyer_wallet_missing" : "seller_wallet_missing");
  }
  // Whoever asks someone for a payment shows them their record. Someone who
  // keeps theirs to themselves has to be the one who asks.
  if ((via === "api" || creator.id !== seller.id) && !seller.recordPublicAt) {
    throw new ApiError("forbidden", "record_private");
  }
  if (creator.id !== seller.id && toStroops(input.amount) < toStroops(MIN_STARTED_AMOUNT)) {
    throw new ApiError("invalid_request", "amount_too_small");
  }
  if (input.item && findBanned(input.item)) throw new ApiError("invalid_request", "item_banned");
  await assertRoom(db, seller, creator, via, now);

  return db.transaction(async (tx) => {
    // One at a time per wallet, or two requests could pick the same amount.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${wallet}))`);
    const payAmount = await freeAmount(tx, wallet, input.amount, now);
    for (let attempt = 0; attempt < 5; attempt++) {
      const [intent] = await tx
        .insert(intents)
        .values({
          id: newIntentId(),
          shortCode: newShortCode(),
          network: PI_NETWORK,
          sellerId: seller.id,
          sellerWallet: wallet,
          amount: normalizeAmount(input.amount),
          payAmount,
          item: input.item?.trim() || null,
          createdVia: via,
          creatorId: via === "app" ? creator.id : null,
          claimedBy: creator.id === seller.id ? null : creator.id,
          createdAt: now,
          expiresAt: new Date(now.getTime() + INTENT_TTL_MS),
        })
        .onConflictDoNothing()
        .returning();
      if (intent) return intent;
    }
    throw new Error("Could not allocate a unique payment code");
  });
}

/** "Send as link": gives the request days instead of an hour. */
export async function keepForLink(db: Db, intent: Intent, seller: User, now = new Date()) {
  if (intent.sellerId !== seller.id) throw new ApiError("not_found", "request_not_found");
  const [kept] = await db
    .update(intents)
    .set({ expiresAt: new Date(now.getTime() + LINK_TTL_MS) })
    .where(and(eq(intents.id, intent.id), eq(intents.status, "open"), gt(intents.expiresAt, now)))
    .returning();
  return kept ?? intent;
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
  /** A buyer says they paid, and the seller has to say whether it's true. */
  asked: boolean;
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
            or(isNotNull(intents.underpaidAmount), isNotNull(intents.offered)),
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
    asked: row.offered !== null,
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
 * The buyer is whoever's wallet paid according to the chain. When nobody has
 * linked that wallet, it's the signed-in person who took the request on. Only
 * they were told its uneven amount and memo, so a payment with either shows
 * the wallet is theirs, and it counts. Otherwise they can speak for the sale,
 * but it counts only once they link the wallet. The wallet itself is never
 * linked from here: it could be an exchange's, which many people pay from.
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
    const [owner] = await tx.select().from(users).where(eq(users.walletAddress, payment.from));
    const [claimer] = intent.claimedBy
      ? await tx
          .select()
          .from(users)
          .where(and(eq(users.id, intent.claimedBy), isNull(users.deletedAt)))
      : [];
    const ownWallet = payment.from === payment.to || payment.from === seller.payoutAddress;
    const buyer = ownWallet ? seller : (owner ?? claimer);
    const askedOnlyThem =
      shortCodeFromMemo(payment.memo) === intent.shortCode ||
      (intent.payAmount !== null && toStroops(payment.amount) === toStroops(intent.payAmount));
    const isTheirs = owner ? owner.verifiedAt !== null : askedOnlyThem;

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
        buyerLinked: buyer !== undefined && buyer.id !== seller.id && isTheirs,
      })
      .onConflictDoNothing()
      .returning();
    if (!created) return null;

    await tx
      .update(intents)
      .set({ status: "paid", underpaidAmount: null, offered: null })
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

/**
 * A buyer opened the request, or went to their wallet. The first signed-in
 * person to go on to paying takes it on, so nobody else pays for the same thing.
 */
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
  if (buyer && stage === "paying") {
    await db
      .update(intents)
      .set({ claimedBy: buyer.id })
      .where(and(eq(intents.id, intent.id), eq(intents.status, "open"), isNull(intents.claimedBy)));
  }
}

/** The buyer says which wallet they paid from, because we couldn't tell. */
export async function namePayer(db: Db, intent: Intent, buyer: User, address: string) {
  const [named] = await db
    .update(intents)
    .set({ payerAddress: address, offered: null, offerRefused: null })
    .where(
      and(
        eq(intents.id, intent.id),
        eq(intents.claimedBy, buyer.id),
        inArray(intents.status, ["open", "expired"]),
      ),
    )
    .returning();
  if (!named) throw new ApiError("conflict", "request_taken");
  return named;
}

/** The seller says whether a payment from a wallet the buyer typed in is theirs. */
export async function answerOffer(
  db: Db,
  intent: Intent,
  seller: User,
  { txHash, theirs }: { txHash: string; theirs: boolean },
): Promise<Trade | null> {
  const { offered } = intent;
  if (intent.sellerId !== seller.id) throw new ApiError("not_found", "request_not_found");
  if (!offered || offered.txHash !== txHash) throw new ApiError("conflict", "offer_changed");
  if (!theirs) {
    await db
      .update(intents)
      .set({ offered: null, offerRefused: txHash })
      .where(and(eq(intents.id, intent.id), eq(intents.status, "open")));
    return null;
  }
  const { from, amount, ledger, at } = offered;
  const payment = {
    id: txHash,
    txHash,
    from,
    to: intent.sellerWallet,
    amount,
    memo: null,
    ledger,
    createdAt: new Date(at),
  };
  // Something else may have been paid with it since.
  if ((await withoutUsed(db, [payment])).length === 0) {
    await db.update(intents).set({ offered: null }).where(eq(intents.id, intent.id));
    throw new ApiError("conflict", "offer_changed");
  }
  return settleIntent(db, intent.id, payment);
}

/**
 * Someone linked a wallet they had already paid from. Those payments become
 * theirs, so nobody loses credit for paying first and linking later. Returns the
 * sellers whose records this can change.
 */
export async function creditEarlierPayments(
  tx: Pick<Db, "update">,
  user: Pick<User, "id">,
  wallet: string,
): Promise<string[]> {
  const mine = await tx
    .update(trades)
    .set({ buyerId: user.id, buyerLinked: true })
    .where(
      and(
        eq(trades.buyerWallet, wallet),
        eq(trades.buyerLinked, false),
        or(isNull(trades.buyerId), eq(trades.buyerId, user.id)),
        ne(trades.sellerId, user.id),
      ),
    )
    .returning({ sellerId: trades.sellerId });
  return [...new Set(mine.map(({ sellerId }) => sellerId))];
}

/** Best effort: the daily job brings records up to date anyway. */
export async function recomputeSellers(db: Db, sellerIds: readonly string[]) {
  for (const id of sellerIds) {
    await recomputeTrust(db, id).catch((error) => console.error("[trust]", error));
  }
}

/**
 * Whether this buyer was on the seller's record without this trade, so that the
 * number doesn't move. Having paid before isn't enough: only a sale that they
 * said arrived, before they answered for this one, puts them there.
 */
export async function alreadyOnRecord(db: Db, trade: Trade): Promise<boolean> {
  if (!trade.buyerId) return false;
  const buyer = await accountsOf(db, trade.buyerId);
  const [answer] = await db
    .select({ at: ratings.createdAt })
    .from(ratings)
    .where(and(eq(ratings.tradeId, trade.id), eq(ratings.raterId, trade.buyerId)));
  const [other] = await db
    .select({ id: trades.id })
    .from(trades)
    .innerJoin(ratings, and(eq(ratings.tradeId, trades.id), eq(ratings.raterId, trades.buyerId)))
    .where(
      and(
        eq(trades.network, trade.network),
        eq(trades.sellerId, trade.sellerId),
        inArray(trades.buyerId, buyer),
        ne(trades.id, trade.id),
        eq(ratings.value, "good"),
        gte(trades.amount, String(MIN_COUNTED_AMOUNT)),
        or(isNull(trades.trail), ne(trades.trail, "returned")),
        answer ? lt(ratings.createdAt, answer.at) : undefined,
      ),
    )
    .limit(1);
  return other !== undefined;
}

/**
 * Which wallet each buyer pays from, for requests where that is enough to tell
 * them apart: the buyer has nothing else open here for the same amount.
 */
async function knownPayers(
  db: Db,
  group: Intent[],
): Promise<Map<string, { payer: string; payerLinked: boolean; payerAlone: boolean }>> {
  const claimers = [...new Set(group.flatMap((intent) => intent.claimedBy ?? []))];
  if (claimers.length === 0) return new Map();
  const oldest = Math.min(...group.map((intent) => intent.expiresAt.getTime()));
  const rows = await db
    .select({ intent: intents, wallet: users.walletAddress })
    .from(intents)
    .innerJoin(users, eq(users.id, intents.claimedBy))
    .where(
      and(
        eq(intents.sellerWallet, group[0].sellerWallet),
        inArray(intents.claimedBy, claimers),
        inArray(intents.status, ["open", "expired"]),
        gt(intents.expiresAt, new Date(oldest - LATE_PAYMENT_GRACE_MS)),
      ),
    );
  const alike = Map.groupBy(
    rows.flatMap(({ intent, wallet }) => {
      const payer = intent.payerAddress ?? wallet;
      const amount = normalizeAmount(intent.amount);
      return payer ? [{ id: intent.id, payer, payerLinked: payer === wallet, amount }] : [];
    }),
    ({ payer, amount }) => `${payer} ${amount}`,
  );
  const perPayer = new Map<string, number>();
  for (const [{ payer }, ...more] of alike.values()) {
    perPayer.set(payer, (perPayer.get(payer) ?? 0) + 1 + more.length);
  }
  return new Map(
    [...alike.values()].flatMap(([one, ...more]) =>
      more.length === 0 ? [[one.id, { ...one, payerAlone: perPayer.get(one.payer) === 1 }]] : [],
    ),
  );
}

/** Payments that already paid for something. One payment never buys two things. */
async function withoutUsed(db: Db, payments: ChainPayment[]): Promise<ChainPayment[]> {
  const spent = await usedPayments(
    db,
    payments.map(({ txHash }) => txHash),
  );
  return payments.filter(({ txHash }) => !spent.has(txHash));
}

/** Which of these already stand for a sale, or for Pi that a seller gave back. */
export async function usedPayments(db: Db, hashes: string[]): Promise<Set<string>> {
  if (hashes.length === 0) return new Set();
  const rows = await db
    .select({ sale: trades.txHash, back: trades.givenBackTx })
    .from(trades)
    .where(or(inArray(trades.txHash, hashes), inArray(trades.givenBackTx, hashes)));
  return new Set(rows.flatMap(({ sale, back }) => (back ? [sale, back] : [sale])));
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
    let payers: Awaited<ReturnType<typeof knownPayers>>;
    try {
      payments = await withoutUsed(db, payments);
      payers = await knownPayers(db, group);
    } catch (error) {
      console.error("[watch] could not prepare the matching", error);
      failedWallets++;
      return;
    }
    for (const intent of group) {
      try {
        const match = matchPayment({ ...intent, ...payers.get(intent.id) }, payments);
        if (match.kind === "settled") {
          const trade = await settleIntent(db, intent.id, match.payment);
          if (trade) settled.push(trade);
          const { txHash } = match.payment;
          payments = payments.filter((payment) => payment.txHash !== txHash);
        } else if (match.kind === "offered") {
          const { txHash, from, amount, ledger, createdAt } = match.payment;
          if (intent.offered?.txHash === txHash) continue;
          await db
            .update(intents)
            .set({ offered: { txHash, from, amount, ledger, at: createdAt.toISOString() } })
            .where(and(eq(intents.id, intent.id), eq(intents.status, "open")));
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
    personId,
    now = new Date(),
    limit = 500,
  }: {
    /** Requests they made, or took on as a buyer. */ personId?: string;
    now?: Date;
    limit?: number;
  } = {},
): Promise<Intent[]> {
  return db
    .select()
    .from(intents)
    .where(
      and(
        eq(intents.network, PI_NETWORK),
        personId ? or(eq(intents.sellerId, personId), eq(intents.claimedBy, personId)) : undefined,
        inArray(intents.status, ["open", "expired"]),
        gt(intents.expiresAt, new Date(now.getTime() - LATE_PAYMENT_GRACE_MS)),
      ),
    )
    .orderBy(intents.createdAt)
    .limit(limit);
}

export interface TradeListItem {
  id: string;
  /** For the short link a seller sends to ask whether it arrived. */
  shortCode: string;
  role: "buyer" | "seller";
  counterparty: string | null;
  amount: string;
  item: string | null;
  settledAt: string;
  /**
   * "rate" while this buyer can still say whether it arrived, and "waiting" while
   * the seller waits for that. "good" once it arrived. Null when nothing's to say.
   */
  status: "rate" | "waiting" | "good" | "problem" | null;
  /** The seller wants to give the Pi back and waits for this buyer's word. */
  giveBackAsks: boolean;
}

/** Long, because things sent by post take weeks. */
export const FEEDBACK_WINDOW_MS = 90 * 24 * 60 * 60_000;
export const feedbackOpen = (settledAt: Date, now: Date) =>
  now.getTime() - settledAt.getTime() <= FEEDBACK_WINDOW_MS;

export async function recentTrades(
  db: Db,
  userId: string,
  { limit = 20, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<TradeListItem[]> {
  const rows = await db
    .select({
      trade: trades,
      item: intents.item,
      shortCode: intents.shortCode,
      dispute: disputes,
    })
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
  return rows.map(({ trade, item, shortCode, dispute }) => {
    const role = trade.sellerId === userId ? "seller" : "buyer";
    const other = role === "seller" ? trade.buyerId : trade.sellerId;
    const buyerRating = ratingBy(trade.id, trade.buyerId);
    const problem = problemState({ buyerId: trade.buyerId, buyerRating, dispute }) !== null;
    const canRate = other !== null && other !== userId && feedbackOpen(trade.settledAt, now);
    const open = canRate ? (role === "buyer" ? "rate" : "waiting") : null;
    const status = problem ? "problem" : (buyerRating ?? open);
    return {
      id: trade.id,
      shortCode,
      role,
      counterparty: other ? (nameOf.get(other) ?? null) : null,
      amount: normalizeAmount(trade.amount),
      item,
      settledAt: trade.settledAt.toISOString(),
      status,
      giveBackAsks:
        role === "buyer" &&
        trade.giveBackAskedAt !== null &&
        trade.giveBackOk === null &&
        trade.givenBackAt === null,
    };
  });
}
