import { timingSafeEqual } from "node:crypto";
import { ApiError, handle } from "@/lib/api/errors";
import { getDb } from "@/lib/db";
import { checkIntents, watchableIntents } from "@/lib/intents/service";

export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Catches payments nobody is watching. Vercel Cron sends the bearer secret. */
export const GET = handle(async (request: Request) => {
  if (!authorized(request)) throw new ApiError("unauthorized");
  const db = await getDb();
  const open = await watchableIntents(db);
  const { settled, failedWallets } = await checkIntents(db, open);
  return Response.json({ checked: open.length, settled: settled.length, failedWallets });
});
