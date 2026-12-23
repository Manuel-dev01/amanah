import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { getDb, schema } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { DEV_PERSONA_HEADER, devPersonasEnabled } from "./dev-persona";

/**
 * Who is making this request. The single place every endpoint asks.
 *
 * Pi sign-in (session 1, step 5) is on hold until the app owner is available.
 * When it lands, this function gains the bearer-session lookup and nothing
 * that calls it changes. Until then, outside local development, everyone is
 * signed out.
 */
export async function getViewer(request: Request): Promise<User | null> {
  if (!devPersonasEnabled()) return null;
  const username = request.headers.get(DEV_PERSONA_HEADER);
  if (!username) return null;
  const db = await getDb();
  const [user] = await db
    .select()
    .from(schema.users)
    .where(
      and(
        eq(sql`lower(${schema.users.username})`, username.toLowerCase()),
        isNull(schema.users.deletedAt),
      ),
    )
    .limit(1);
  return user ?? null;
}

export async function requireViewer(request: Request): Promise<User> {
  const viewer = await getViewer(request);
  if (!viewer) throw new ApiError("unauthorized", "sign_in_required");
  return viewer;
}
