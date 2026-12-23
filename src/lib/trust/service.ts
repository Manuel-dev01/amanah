import "server-only";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { PI_NETWORK } from "@/lib/pi/network";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import {
  computeTrust,
  explain,
  type TrustPerson,
  type TrustResult,
  type TrustTrade,
} from "./engine";

const { trades, ratings, disputes, users, trustScores } = schema;

/** What anyone may see. Collusion flags are deliberately absent. */
export interface PublicTrust {
  username: string;
  verified: boolean;
  memberSince: string;
  pro: boolean;
  score: number;
  independentCounterparties: number;
  settledTrades: number;
  cities: number;
  daysActive: number;
  problems: number;
  explanation: string;
  computedAt: string | null;
}

async function loadTrades(db: Db, userIds: string[]): Promise<TrustTrade[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .select({
      id: trades.id,
      buyerId: trades.buyerId,
      sellerId: trades.sellerId,
      amount: trades.amount,
      settledAt: trades.settledAt,
      bothVerified: trades.bothVerified,
      buyerRating: ratings.value,
      disputeOpenedBy: disputes.openedBy,
      disputeResolution: disputes.resolution,
    })
    .from(trades)
    .leftJoin(ratings, and(eq(ratings.tradeId, trades.id), eq(ratings.raterId, trades.buyerId)))
    .leftJoin(disputes, eq(disputes.tradeId, trades.id))
    .where(
      and(
        eq(trades.network, PI_NETWORK),
        or(inArray(trades.sellerId, userIds), inArray(trades.buyerId, userIds)),
      ),
    );
  return rows.map((row) => ({
    id: row.id,
    buyerId: row.buyerId,
    sellerId: row.sellerId,
    amount: Number(row.amount),
    settledAt: row.settledAt,
    bothVerified: row.bothVerified,
    buyerRating: row.buyerRating,
    lostDispute:
      (row.disputeResolution === "for_opener" && row.disputeOpenedBy === row.buyerId) ||
      (row.disputeResolution === "against_opener" && row.disputeOpenedBy === row.sellerId),
  }));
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
      },
    ]),
  );
  return computeTrust(userId, all, people, now);
}

export async function recomputeTrust(db: Db, userId: string, now = new Date()) {
  const result = await calculateTrust(db, userId, now);
  const row = {
    score: result.score,
    independentCounterparties: result.independentCounterparties,
    settledTrades: result.settledTrades,
    cities: result.cities,
    daysActive: result.daysActive,
    problems: result.problems,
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

export async function findUserByUsername(db: Db, username: string): Promise<User | null> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(sql`lower(${users.username})`, username.toLowerCase()), isNull(users.deletedAt)))
    .limit(1);
  return user ?? null;
}

export async function publicTrust(db: Db, user: User, now = new Date()): Promise<PublicTrust> {
  const [stored] = await db
    .select()
    .from(trustScores)
    .where(eq(trustScores.userId, user.id))
    .limit(1);
  return {
    username: user.username,
    verified: user.verifiedAt !== null,
    memberSince: user.createdAt.toISOString(),
    pro: user.proUntil !== null && user.proUntil > now,
    score: stored?.score ?? 0,
    independentCounterparties: stored?.independentCounterparties ?? 0,
    settledTrades: stored?.settledTrades ?? 0,
    cities: stored?.cities ?? 0,
    daysActive: stored?.daysActive ?? 0,
    problems: stored?.problems ?? 0,
    explanation: stored?.explanation ?? "No settled trades with verified Pioneers yet.",
    computedAt: stored?.computedAt.toISOString() ?? null,
  };
}
