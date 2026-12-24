import "server-only";
import { timingSafeEqual } from "node:crypto";
import { ApiError } from "./errors";

/** Lets only Vercel Cron in, which sends the bearer secret. */
export function requireCron(request: Request): void {
  const secret = process.env.CRON_SECRET;
  if (!secret && process.env.NODE_ENV !== "production") return;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new ApiError("unauthorized");
  }
}
