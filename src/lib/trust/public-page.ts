import "server-only";
import { cache } from "react";
import { getDb } from "@/lib/db";
import { listingsOf } from "@/lib/listings/service";
import { proofOf } from "./anchor";
import { findUserByUsername, publicTrust } from "./service";

/** Null when nobody has that name. Only the name of someone who keeps their record private. */
export const loadTrust = cache(async (username: string) => {
  const db = await getDb();
  const user = await findUserByUsername(db, username);
  if (!user) return null;
  if (!user.recordPublicAt) return { hidden: true as const, username: user.username };
  const [trust, listings, proof] = await Promise.all([
    publicTrust(db, user),
    listingsOf(db, user.id),
    proofOf(db, user.id),
  ]);
  return { hidden: false as const, ...trust, listings, canCheck: proof !== null };
});
