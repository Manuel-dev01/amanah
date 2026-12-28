import "server-only";
import { after } from "next/server";
import { ApiError } from "@/lib/api/errors";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { findUserByUsername } from "@/lib/trust/service";
import { noteVisit } from "@/lib/users/service";
import { DEV_PERSONA_HEADER, devPersonasEnabled } from "./dev-persona";
import { bearerSession, sessionUser } from "./session";

/** Who is making this request. The single place every endpoint asks. */
export async function getViewer(request: Request): Promise<User | null> {
  if (devPersonasEnabled()) {
    const persona = request.headers.get(DEV_PERSONA_HEADER);
    if (persona) return findUserByUsername(await getDb(), persona);
  }
  const token = bearerSession(request);
  return token ? sessionUser(await getDb(), token) : null;
}

export async function requireViewer(request: Request): Promise<User> {
  const viewer = await getViewer(request);
  if (viewer) {
    // Every signed-in day counts, whichever screen they came for.
    after(async () => {
      await noteVisit(await getDb(), viewer).catch((error) => console.warn("[visit]", error));
    });
    return viewer;
  }
  // Tells the app to forget a session that has run out.
  throw new ApiError(
    "unauthorized",
    bearerSession(request) ? "session_expired" : "sign_in_required",
  );
}
