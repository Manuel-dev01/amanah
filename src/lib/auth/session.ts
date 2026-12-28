import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt, ne, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { creditEarlierPayments, recomputeSellers } from "@/lib/intents/service";
import { noteInvite } from "@/lib/invites/service";
import { PI_NETWORK, type PiNetwork } from "@/lib/pi/network";
import type { PiIdentity } from "@/lib/pi/identity";
import { walletMark } from "@/lib/users/gone";
import { locales, type Locale } from "@/i18n/routing";

const { users, sessions } = schema;

/** The app signs people in again quietly on each visit, so this can be short. */
export const SESSION_TTL_MS = 14 * 86_400_000;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Pi's uid is random and only for this app, so nobody can work back from this. */
export const personKeyOf = (uid: string) => hash(`amanah-person:${uid}`);

/** Reads our own session token. API keys (`amn_`) are a different thing. */
export function bearerSession(request: Request): string | null {
  return /^Bearer (ams_[\w-]+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
}

/**
 * The wallet to use: the one we already have if Pi still lists it, so a
 * reordered answer can't move someone's payments to another address.
 */
export function chooseWallet(
  current: string | null,
  identity: Pick<PiIdentity, "wallets" | "migratedWallets">,
  network: PiNetwork = PI_NETWORK,
): string | null {
  const { wallets, migratedWallets } = identity;
  if (!wallets && !migratedWallets) return current;
  const all = wallets ?? [];
  const migrated = migratedWallets ?? [];
  const candidates = network === "mainnet" ? [...migrated, ...all] : [...all, ...migrated];
  if (current && candidates.includes(current)) return current;
  // One list missing means Pi didn't fully answer. Don't drop a wallet on that.
  if (current && (!wallets || !migratedWallets)) return current;
  return candidates[0] ?? null;
}

function language(preferred: string | null, appLocale: Locale): Locale {
  const short = preferred?.toLowerCase().split(/[-_]/)[0];
  // Phones call Tagalog "fil".
  const wanted = short === "fil" ? "tl" : short;
  return locales.find((locale) => locale === wanted) ?? appLocale;
}

/**
 * Hands an account to the uid Pi uses for its owner now. Pi vouches for the
 * username, but a name alone mustn't inherit a good record: it goes private,
 * loses its wallet and can't be paid until the same wallet is linked again.
 */
async function moveAccount(tx: Pick<Db, "select" | "update" | "delete">, id: string, uid: string) {
  const [old] = await tx.select().from(users).where(eq(users.id, id)).for("update");
  await tx
    .update(users)
    .set({
      piUid: uid,
      returnWallet: old.walletAddress ? walletMark(old.walletAddress) : old.returnWallet,
      walletAddress: null,
      verifiedAt: null,
      payoutAddress: null,
      recordPublicAt: null,
      checkableAt: null,
    })
    .where(eq(users.id, id));
  await tx.delete(sessions).where(eq(sessions.userId, id));
}

/** Creates or updates the person Pi confirmed, and starts a session for them. */
export async function startSession(
  db: Db,
  identity: PiIdentity,
  appLocale: Locale,
  now = new Date(),
  /** Pi name of whoever brought them. Only counts for a new person. */
  invitedBy?: string,
): Promise<{ token: string; user: User }> {
  let sellers: string[] = [];
  const started = await db.transaction(async (tx) => {
    // Pi's uid is the identity. The same username under another uid can be a
    // token issued to a different app, so it must never open this account.
    const [taken] = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(sql`lower(${users.username})`, identity.username.toLowerCase()),
          ne(users.piUid, identity.uid),
        ),
      )
      .limit(1);
    const own = () => tx.select().from(users).where(eq(users.piUid, identity.uid)).limit(1);
    let [existing] = await own();
    if (taken) {
      // Pi changes the uid of someone who takes back our permission and returns.
      if (!identity.ourApp || existing) throw new ApiError("conflict", "account_conflict");
      await moveAccount(tx, taken.id, identity.uid);
      [existing] = await own();
    }

    let walletAddress = chooseWallet(existing?.walletAddress ?? null, identity);
    let verifiedAt = existing?.verifiedAt ?? null;
    if (identity.migratedWallets) {
      verifiedAt = identity.migratedWallets.length > 0 ? (verifiedAt ?? now) : null;
    }
    if (walletAddress) {
      const [holder] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.walletAddress, walletAddress), ne(users.piUid, identity.uid)))
        .limit(1);
      // One wallet counts as one person, or a second account could vouch for the first.
      if (holder) {
        walletAddress = null;
        verifiedAt = null;
      }
    }

    // After a move, only the wallet they had before shows that it's them.
    const waiting = existing?.returnWallet ?? null;
    if (waiting && (!walletAddress || walletMark(walletAddress) !== waiting)) {
      walletAddress = null;
      verifiedAt = null;
    }

    const walletChanged = walletAddress !== (existing?.walletAddress ?? null);
    // Stays the same through a new uid, or their buyers would count them twice.
    const personKey = existing?.personKey ?? personKeyOf(identity.uid);
    const values = {
      personKey,
      username: identity.username,
      walletAddress,
      verifiedAt,
      walletFirstSeenAt: walletChanged ? null : (existing?.walletFirstSeenAt ?? null),
      returnWallet: walletAddress ? null : waiting,
      locale: language(identity.preferredLanguage, appLocale),
    };
    const [user] = await tx
      .insert(users)
      .values({ piUid: identity.uid, ...values })
      .onConflictDoUpdate({ target: users.piUid, set: values })
      .returning();
    if (walletChanged && walletAddress && verifiedAt) {
      sellers = await creditEarlierPayments(tx, user, walletAddress);
    }

    if (!existing && invitedBy) {
      const [before] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.personKey, personKey), ne(users.id, user.id)))
        .limit(1);
      // Someone who deleted their data and came back isn't a new person.
      if (!before) await noteInvite(tx, user, invitedBy);
    }

    await tx.delete(sessions).where(lt(sessions.expiresAt, now));
    const token = `ams_${randomBytes(32).toString("base64url")}`;
    await tx.insert(sessions).values({
      userId: user.id,
      tokenHash: hash(token),
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
    });
    return { token, user };
  });
  await recomputeSellers(db, sellers);
  return started;
}

export async function sessionUser(db: Db, token: string, now = new Date()): Promise<User | null> {
  const [row] = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, hash(token)),
        gt(sessions.expiresAt, now),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  return row?.user ?? null;
}

export async function endSession(db: Db, token: string) {
  await db.delete(sessions).where(eq(sessions.tokenHash, hash(token)));
}
