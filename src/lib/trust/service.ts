import "server-only";
import { and, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ApiError } from "@/lib/api/errors";
import { PI_NETWORK } from "@/lib/pi/network";
import { schema, type Db } from "@/lib/db";
import type { DisputeReason, User } from "@/lib/db/schema";
import { markOf } from "@/lib/users/gone";
import { chooseSeeds, personalisedPageRank } from "./pagerank";
import {
  computeTrust,
  explain,
  isBetweenPeople,
  isAnswered,
  NO_RECORD,
  type TrustPerson,
  type TrustResult,
  type TrustTrade,
} from "./engine";
import { countPraise, type Praise } from "./praise";
import { problemState, type ProblemState } from "./problem";
import { rangeOf, type SaleSizes } from "./sizes";

const { trades, ratings, disputes, users, trustScores } = schema;
const buyers = alias(users, "buyers");
const sellers = alias(users, "sellers");

/** What anyone may see. Collusion flags are deliberately absent. */
export interface PublicTrust {
  username: string;
  /** They paid from this wallet once, so it's theirs. Says nothing else about them. */
  walletLinked: boolean;
  /** One of Amanah's own people, whose sales never count. */
  team: boolean;
  memberSince: string;
  /** Only if they added one. */
  city: string | null;
  /** False until we know where to send them Pi. */
  canBePaid: boolean;
  score: number;
  /** Different buyers who paid from their own wallet and said it arrived. */
  independentCounterparties: number;
  /** More buyers who did, but whose wallet it was isn't known. */
  unlinkedCounterparties: number;
  /** Sales whose buyer said how it went. A payment alone isn't one. */
  settledTrades: number;
  /** Paid, and still waiting for the buyer's word. */
  unconfirmed: number;
  /** Those of them paid more than 30 days ago. */
  unanswered: number;
  cities: number;
  daysActive: number;
  /** Different buyers who reported a problem that still stands. */
  problems: number;
  /** Those of them whose Pi the seller gave back, as the blockchain shows. */
  problemsGivenBack: number;
  /** Arrived, but too small to add a buyer. */
  smallSales: number;
  /** Arrived, but the Pi went back to the buyer. */
  returnedSales: number;
  /** Ranges, never sums. Null until three buyers count. */
  sizes: SaleSizes | null;
  /** The newest problem, in fixed words. Never who reported it or what they wrote. */
  latestProblem: {
    at: string;
    reason: DisputeReason | null;
    state: ProblemState;
    givenBack: boolean;
  } | null;
  explanation: string;
  /** Percentile by who trusts whom, 0 to 100. Null until there's enough data. */
  networkRank: number | null;
  /**
   * Buyers with a problem on earlier records of the same person, who deleted
   * their data and came back. Otherwise deleting would wipe a bad record clean.
   */
  earlierProblems: number;
  /** Fixed phrases buyers picked, with how many different buyers did. */
  praise: Partial<Record<Praise, number>>;
  /** They let anyone count the record again and look payments up. */
  checkable: boolean;
  computedAt: string | null;
}

const selectTrades = (db: Db, where: SQL | undefined) =>
  db
    .select({
      id: trades.id,
      buyerId: trades.buyerId,
      sellerId: trades.sellerId,
      amount: trades.amount,
      settledAt: trades.settledAt,
      buyerLinked: trades.buyerLinked,
      buyerWallet: trades.buyerWallet,
      trail: trades.trail,
      givenBackAt: trades.givenBackAt,
      team: sql<boolean>`coalesce(${buyers.isTeam}, false) or ${sellers.isTeam}`,
      buyerRating: ratings.value,
      dispute: {
        openedBy: disputes.openedBy,
        status: disputes.status,
        resolution: disputes.resolution,
        reason: disputes.reason,
        createdAt: disputes.createdAt,
      },
    })
    .from(trades)
    .innerJoin(sellers, eq(sellers.id, trades.sellerId))
    .leftJoin(buyers, eq(buyers.id, trades.buyerId))
    .leftJoin(ratings, and(eq(ratings.tradeId, trades.id), eq(ratings.raterId, trades.buyerId)))
    .leftJoin(disputes, eq(disputes.tradeId, trades.id))
    .where(and(eq(trades.network, PI_NETWORK), where));
type TradeRow = Awaited<ReturnType<typeof selectTrades>>[number];

async function loadTrades(db: Db, userIds: string[]): Promise<TrustTrade[]> {
  if (userIds.length === 0) return [];
  const rows = await selectTrades(
    db,
    or(inArray(trades.sellerId, userIds), inArray(trades.buyerId, userIds)),
  );
  return rows.map(toTrustTrade);
}

function toTrustTrade(row: TradeRow): TrustTrade {
  return {
    id: row.id,
    buyerId: row.buyerId,
    sellerId: row.sellerId,
    amount: Number(row.amount),
    settledAt: row.settledAt,
    buyerLinked: row.buyerLinked,
    buyerWallet: markOf(row.buyerWallet),
    team: row.team,
    arrived: row.buyerRating === "good",
    problem: problemState(row) !== null,
    returned: row.trail === "returned",
    givenBack: row.givenBackAt !== null,
  };
}

export async function calculateTrust(
  db: Db,
  userId: string,
  now = new Date(),
): Promise<TrustResult> {
  const own = await loadTrades(db, [userId]);
  const counterparties = [...new Set(own.flatMap((t) => [t.buyerId, t.sellerId]))].filter(
    (id): id is string => id !== null && id !== userId,
  );
  const around = await loadTrades(db, counterparties);
  const all = [...new Map([...own, ...around].map((t) => [t.id, t])).values()];

  const ids = [userId, ...counterparties];
  const rows = await db.select().from(users).where(inArray(users.id, ids));
  const people = new Map<string, TrustPerson>(
    rows.map((u) => [
      u.id,
      {
        id: u.id,
        since:
          u.walletFirstSeenAt && u.walletFirstSeenAt < u.createdAt
            ? u.walletFirstSeenAt
            : u.createdAt,
        city: u.city,
        person: u.personKey,
      },
    ]),
  );
  return computeTrust(userId, all, people, now);
}

/** Only from buyers who are in the number, so that friends can't write it. */
async function praiseOf(db: Db, { verdicts }: TrustResult) {
  const buyerOf = new Map(verdicts.filter((v) => v.counts).map((v) => [v.id, v.buyerId]));
  if (buyerOf.size === 0) return {};
  const rows = await db
    .select({ tradeId: ratings.tradeId, praise: ratings.praise })
    .from(ratings)
    .innerJoin(trades, and(eq(trades.id, ratings.tradeId), eq(trades.buyerId, ratings.raterId)))
    .where(and(inArray(ratings.tradeId, [...buyerOf.keys()]), isNotNull(ratings.praise)));
  return countPraise(rows.map(({ tradeId, praise }) => ({ buyer: buyerOf.get(tradeId)!, praise })));
}

export async function recomputeTrust(db: Db, userId: string, now = new Date()) {
  const result = await calculateTrust(db, userId, now);
  const row = {
    score: result.score,
    independentCounterparties: result.independentCounterparties,
    unlinkedCounterparties: result.unlinkedCounterparties,
    settledTrades: result.settledTrades,
    unconfirmed: result.unconfirmed,
    unanswered: result.unanswered,
    praise: await praiseOf(db, result),
    cities: result.cities,
    daysActive: result.daysActive,
    problems: result.problems,
    problemsGivenBack: result.problemsGivenBack,
    smallSales: result.smallSales,
    returnedSales: result.returnedSales,
    usualSize: result.sizes?.usual ?? null,
    largestSize: result.sizes?.largest ?? null,
    explanation: explain(result),
    flags: result.flags.map(({ code, reason }) => ({ code, reason })),
    computedAt: now,
  };
  await db
    .insert(trustScores)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: trustScores.userId, set: row });
  return result;
}

/** Every account that belongs to the same person as this one, itself included. */
export async function accountsOf(db: Db, userId: string): Promise<string[]> {
  const [user] = await db.select({ key: users.personKey }).from(users).where(eq(users.id, userId));
  if (!user?.key) return [userId];
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.personKey, user.key));
  return rows.map(({ id }) => id);
}

/**
 * After a trade settles. A payment can also close a circle, which changes what
 * the buyer and the others in it are worth, so their records are done again too.
 */
export async function recomputeAround(
  db: Db,
  trade: { sellerId: string; buyerId: string | null },
  now = new Date(),
) {
  const { flags } = await recomputeTrust(db, trade.sellerId, now);
  const around = new Set(flags.flatMap((flag) => flag.counterparties));
  if (trade.buyerId) around.add(trade.buyerId);
  around.delete(trade.sellerId);
  // Deleted accounts appear in the graph under a made-up ID.
  for (const id of around) if (id.includes(":")) around.delete(id);
  if (around.size === 0) return;
  const known = await db
    .select({ id: trustScores.userId })
    .from(trustScores)
    .where(inArray(trustScores.userId, [...around]))
    .limit(20);
  for (const { id } of known) await recomputeTrust(db, id, now);
}

/**
 * Brings every record up to date once a day: older trades weigh less as time
 * passes, and this repairs anything that failed right after a payment.
 */
export async function recomputeAll(db: Db, now = new Date(), until = Infinity): Promise<number> {
  const rows = await db
    .select({ id: trustScores.userId })
    .from(trustScores)
    .innerJoin(users, eq(users.id, trustScores.userId))
    .where(isNull(users.deletedAt))
    .orderBy(trustScores.computedAt);
  let done = 0;
  for (const { id } of rows) {
    if (Date.now() >= until) break;
    try {
      await recomputeTrust(db, id, now);
      done++;
    } catch (error) {
      console.error(`[trust] could not bring ${id} up to date`, error);
    }
  }
  return done;
}

export async function findUserByUsername(db: Db, username: string): Promise<User | null> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(sql`lower(${users.username})`, username.toLowerCase()), isNull(users.deletedAt)))
    .limit(1);
  return user ?? null;
}

async function latestProblem(db: Db, sellerId: string): Promise<PublicTrust["latestProblem"]> {
  const rows = await selectTrades(db, eq(trades.sellerId, sellerId)).orderBy(
    desc(sql`coalesce(${disputes.createdAt}, ${trades.settledAt})`),
  );
  for (const row of rows) {
    if (!isBetweenPeople(toTrustTrade(row))) continue;
    const state = problemState(row);
    if (!state) continue;
    const reported = state !== "reported" && row.dispute?.openedBy === row.buyerId;
    return {
      at: ((reported && row.dispute?.createdAt) || row.settledAt).toISOString(),
      reason: reported ? (row.dispute?.reason ?? null) : null,
      state,
      givenBack: row.givenBackAt !== null,
    };
  }
  return null;
}

/** Different buyers with a problem on the records this person deleted. */
async function earlierProblems(db: Db, user: Pick<User, "id" | "personKey">): Promise<number> {
  if (!user.personKey) return 0;
  const before = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(eq(users.personKey, user.personKey), ne(users.id, user.id), isNotNull(users.deletedAt)),
    );
  if (before.length === 0) return 0;
  const rows = await selectTrades(
    db,
    inArray(
      trades.sellerId,
      before.map(({ id }) => id),
    ),
  );
  const unhappy = rows
    .filter((row) => isBetweenPeople(toTrustTrade(row)) && problemState(row) !== null)
    .map(({ buyerId }) => buyerId!);
  const personOf = await peopleBehind(db, [...new Set(unhappy)]);
  return new Set(unhappy.map(personOf)).size;
}

/** Where to send someone Pi: the wallet they proved, or else the one they typed in. */
export const payoutOf = (user: Pick<User, "walletAddress" | "payoutAddress">) =>
  user.walletAddress ?? user.payoutAddress;

/** For everything open to strangers: only people who chose to show their record. */
export async function findPublicUser(db: Db, username: string): Promise<User> {
  const user = await findUserByUsername(db, username);
  if (!user) throw new ApiError("not_found", "user_not_found");
  if (!user.recordPublicAt) throw new ApiError("forbidden", "record_private");
  return user;
}

export async function publicTrust(db: Db, user: User): Promise<PublicTrust> {
  const [stored] = await db
    .select()
    .from(trustScores)
    .where(eq(trustScores.userId, user.id))
    .limit(1);
  const before = await earlierProblems(db, user);
  return {
    username: user.username,
    walletLinked: user.walletAddress !== null && user.verifiedAt !== null,
    team: user.isTeam,
    memberSince: user.createdAt.toISOString(),
    city: user.city,
    canBePaid: payoutOf(user) !== null,
    score: stored?.score ?? 0,
    independentCounterparties: stored?.independentCounterparties ?? 0,
    unlinkedCounterparties: stored?.unlinkedCounterparties ?? 0,
    settledTrades: stored?.settledTrades ?? 0,
    unconfirmed: stored?.unconfirmed ?? 0,
    unanswered: stored?.unanswered ?? 0,
    cities: stored?.cities ?? 0,
    daysActive: stored?.daysActive ?? 0,
    problems: stored?.problems ?? 0,
    problemsGivenBack: stored?.problemsGivenBack ?? 0,
    smallSales: stored?.smallSales ?? 0,
    returnedSales: stored?.returnedSales ?? 0,
    sizes:
      stored?.usualSize != null && stored.largestSize != null
        ? { usual: rangeOf(stored.usualSize), largest: rangeOf(stored.largestSize) }
        : null,
    latestProblem: stored?.problems ? await latestProblem(db, user.id) : null,
    earlierProblems: before,
    explanation:
      (stored?.explanation ?? NO_RECORD) +
      (before > 0
        ? ` This person deleted an earlier record, on which ${before === 1 ? "1 buyer" : `${before} buyers`} reported a problem.`
        : ""),
    networkRank: stored?.networkRank ?? null,
    praise: stored?.praise ?? {},
    checkable: user.checkableAt !== null && user.recordPublicAt !== null,
    computedAt: stored?.computedAt.toISOString() ?? null,
  };
}

const RANK_WINDOW_MS = 365 * 86_400_000;
/** Below this many ranked people a percentile says nothing. */
const MIN_RANKED = 50;

export interface TrustMonth {
  /** "2026-12" */
  month: string;
  trades: number;
  /** Different buyers in that month, among sales they spoke for. */
  buyers: number;
  /** Different buyers with a problem. */
  problems: number;
}

/** Turns an account into the person behind it, for counting different people. */
async function peopleBehind(db: Db, ids: string[]): Promise<(id: string) => string> {
  const rows = ids.length
    ? await db
        .select({ id: users.id, key: users.personKey })
        .from(users)
        .where(inArray(users.id, ids))
    : [];
  const keys = new Map(rows.map(({ id, key }) => [id, key ?? id]));
  return (id) => keys.get(id) ?? id;
}

/** What a seller did month by month, over the last year. Newest first. */
export async function trustMonths(db: Db, userId: string, now = new Date()): Promise<TrustMonth[]> {
  const found = await selectTrades(
    db,
    and(
      eq(trades.sellerId, userId),
      gt(trades.settledAt, new Date(now.getTime() - RANK_WINDOW_MS)),
    ),
  );
  const rows = found.filter((row) => {
    const trade = toTrustTrade(row);
    return isBetweenPeople(trade) && isAnswered(trade);
  });
  const personOf = await peopleBehind(db, [...new Set(rows.flatMap((row) => row.buyerId ?? []))]);
  const months = new Map<string, { trades: number; buyers: Set<string>; problems: Set<string> }>();
  for (const row of rows) {
    const month = row.settledAt.toISOString().slice(0, 7);
    const entry = months.get(month) ?? { trades: 0, buyers: new Set(), problems: new Set() };
    months.set(month, entry);
    entry.trades++;
    const buyer = row.buyerId && personOf(row.buyerId);
    if (buyer) entry.buyers.add(buyer);
    if (buyer && problemState(row) !== null) entry.problems.add(buyer);
  }
  return [...months]
    .map(([month, { trades, buyers, problems }]) => ({
      month,
      trades,
      buyers: buyers.size,
      problems: problems.size,
    }))
    .sort((a, b) => b.month.localeCompare(a.month));
}

/** Trust engine v2 over the whole graph. Run by the cron job, not per request. */
export async function recomputeRanks(db: Db, now = new Date()): Promise<number> {
  const rows = await selectTrades(
    db,
    gt(trades.settledAt, new Date(now.getTime() - RANK_WINDOW_MS)),
  );
  const scores = await db
    .select({ score: trustScores, since: users.createdAt })
    .from(trustScores)
    .innerJoin(users, eq(users.id, trustScores.userId));
  const seeds = chooseSeeds(
    scores.map(({ score, since }) => ({
      id: score.userId,
      since,
      independentCounterparties: score.independentCounterparties,
      problems: score.problems,
      flagged: score.flags.length > 0,
    })),
    now,
  );
  // With no seeds, rank would flow from everyone, including a ring of fakes.
  if (seeds.length === 0) return 0;
  const ranks = personalisedPageRank(rows.map(toTrustTrade), seeds, now);
  const ranked = scores.filter(({ score }) => (ranks.get(score.userId) ?? 0) > 0);
  if (ranked.length < MIN_RANKED) return 0;
  ranked.sort((a, b) => ranks.get(a.score.userId)! - ranks.get(b.score.userId)!);
  await db.transaction(async (tx) => {
    await tx.update(trustScores).set({ networkRank: null });
    for (const [i, { score }] of ranked.entries()) {
      await tx
        .update(trustScores)
        .set({ networkRank: Math.round((100 * i) / (ranked.length - 1)) })
        .where(eq(trustScores.userId, score.userId));
    }
  });
  return ranked.length;
}
