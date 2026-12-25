import "server-only";
import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import { lt, sql } from "drizzle-orm";
import { getDb, schema, type Db } from "@/lib/db";
import { ApiError } from "./errors";

interface Window {
  count: number;
  resetAt: number;
}

const memory = new Map<string, Window>();
let redis: Redis | null | undefined;

function getRedis(): Redis | null {
  if (redis === undefined) {
    const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
    redis = url && token ? new Redis({ url, token }) : null;
  }
  return redis;
}

function hitMemory(key: string, windowSeconds: number): number {
  const now = Date.now();
  if (memory.size > 10_000) {
    for (const [k, w] of memory) if (w.resetAt <= now) memory.delete(k);
  }
  const current = memory.get(key);
  if (!current || current.resetAt <= now) {
    memory.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return 1;
  }
  return ++current.count;
}

const { rateLimits } = schema;

/** The same counter in the database, where every server sees it. */
export async function hitDatabase(
  db: Db,
  key: string,
  windowSeconds: number,
  now = new Date(),
): Promise<number> {
  const resetAt = new Date(now.getTime() + windowSeconds * 1000);
  const over = sql`${rateLimits.resetAt} <= ${now.toISOString()}::timestamptz`;
  const [row] = await db
    .insert(rateLimits)
    .values({ keyHash: createHash("sha256").update(key).digest("hex"), count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.keyHash,
      set: {
        count: sql`case when ${over} then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${over} then excluded.reset_at else ${rateLimits.resetAt} end`,
      },
    })
    .returning({ count: rateLimits.count });
  return row.count;
}

export async function forgetOldLimits(db: Db, now = new Date()) {
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, now));
}

/** From here on a limit protects money or people, not just one busy server. */
const SHARED_FROM_SECONDS = 600;

/** Fixed-window counter. Returns whether this call is within the limit. */
export async function withinLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const client = getRedis();
  if (!client) {
    if (windowSeconds >= SHARED_FROM_SECONDS && process.env.DATABASE_URL) {
      return (await hitDatabase(await getDb(), key, windowSeconds)) <= limit;
    }
    return hitMemory(key, windowSeconds) <= limit;
  }
  const bucket = Math.floor(Date.now() / 1000 / windowSeconds);
  const redisKey = `rl:${key}:${bucket}`;
  try {
    const [count] = await client
      .multi()
      .incr(redisKey)
      .expire(redisKey, windowSeconds)
      .exec<[number, number]>();
    return count <= limit;
  } catch (error) {
    // A Redis outage should degrade to per-instance limits, not take us down.
    console.error("[rate-limit] redis failed", error);
    return hitMemory(key, windowSeconds) <= limit;
  }
}

export async function enforceLimit(key: string, limit: number, windowSeconds: number) {
  if (!(await withinLimit(key, limit, windowSeconds))) {
    // "Wait a minute" is no help when it takes hours.
    const reason = windowSeconds >= 3600 ? "try_later" : "rate_limited";
    throw new ApiError("rate_limited", reason, windowSeconds);
  }
}

/** Vercel sets x-forwarded-for itself, so its first entry is the real client. */
export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
