import "server-only";
import { StrKey } from "@stellar/stellar-sdk";
import { and, eq, isNull } from "drizzle-orm";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { findUserByUsername, publicTrust, type PublicTrust } from "@/lib/trust/service";
import type { Lookup } from "./lookup";

const { users, trustScores } = schema;

/** What a stranger may learn from a Pi name or a wallet address. */
export type WhoResult =
  | {
      kind: "record";
      trust: PublicTrust;
      /** Some buyers were left out, because the same Pi seems to go round between them. */
      circle: boolean;
    }
  /** The name only when they asked by name: a wallet must not give one away. */
  | { kind: "private"; name: string | null }
  /** Someone typed this address in, and never showed that it's theirs. */
  | { kind: "typed" }
  | { kind: "none" }
  | { kind: "not_a_wallet" };

const CIRCLES = ["reciprocal", "circle", "isolated_cluster"];

async function recordOf(db: Db, user: User): Promise<WhoResult> {
  const [stored] = await db
    .select({ flags: trustScores.flags })
    .from(trustScores)
    .where(eq(trustScores.userId, user.id));
  return {
    kind: "record",
    trust: await publicTrust(db, user),
    circle: stored?.flags.some(({ code }) => CIRCLES.includes(code)) ?? false,
  };
}

export async function lookUp(db: Db, who: Lookup): Promise<WhoResult> {
  if ("name" in who) {
    const user = await findUserByUsername(db, who.name);
    if (!user) return { kind: "none" };
    return user.recordPublicAt ? recordOf(db, user) : { kind: "private", name: user.username };
  }
  if (!StrKey.isValidEd25519PublicKey(who.wallet)) return { kind: "not_a_wallet" };
  const [owner] = await db
    .select()
    .from(users)
    .where(and(eq(users.walletAddress, who.wallet), isNull(users.deletedAt)));
  if (owner?.verifiedAt) {
    return owner.recordPublicAt ? recordOf(db, owner) : { kind: "private", name: null };
  }
  const [typed] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.payoutAddress, who.wallet), isNull(users.deletedAt)))
    .limit(1);
  return { kind: typed ? "typed" : "none" };
}
