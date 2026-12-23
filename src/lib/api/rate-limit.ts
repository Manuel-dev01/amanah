import "server-only";
import { Redis } from "@upstash/redis";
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
    if (!redis && process.env.NODE_ENV === "production") {
      console.warn("[rate-limit] Upstash is not configured; limits are per instance only");
    }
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

/** Fixed-window counter. Returns whether this call is within the limit. */
export async function withinLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const client = getRedis();
  if (!client) return hitMemory(key, windowSeconds) <= limit;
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
    throw new ApiError("rate_limited", "rate_limited", windowSeconds);
  }
}

/** Vercel sets x-forwarded-for itself, so its first entry is the real client. */
export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
