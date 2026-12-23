import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { walletFirstSeen } from "@/lib/chain/horizon";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { PI_NETWORK, network } from "@/lib/pi/network";
import { piPayments, type PiPayment, type PiPayments } from "@/lib/pi/payments";
import { hasPiApiKey } from "@/lib/pi/platform";
import { CONNECT_AMOUNT, CONNECT_KIND, type WalletStatus } from "./terms";

/**
 * Connects a wallet by having its owner pay the app 0.01 Pi. Pi's own payment
 * record then names both the person and the wallet, so nothing the phone says
 * is trusted. On Mainnet a wallet needs Pi's identity check before it can pay,
 * which is why paying also gives the badge. On Testnet it proves only the
 * wallet, and the app labels people there as test accounts.
 *
 * Pi's SDK repeats a step that is slow, so each one is safe to run twice.
 */
const { users, walletLinks } = schema;
const PUBLIC_KEY = /^G[A-Z2-7]{55}$/;

export const walletStatus = (user: Pick<User, "walletAddress">): WalletStatus => ({
  address: user.walletAddress,
  open: hasPiApiKey() || devPersonasEnabled(),
});

function refuse(id: string, why: string): never {
  console.warn(`[wallet] payment ${id} refused: ${why}`);
  throw new ApiError("invalid_request", "payment_not_accepted");
}

async function loadOwn(user: User, id: string, pi: PiPayments): Promise<PiPayment> {
  const payment = await pi.get(id);
  if (payment.identifier !== id) refuse(id, "another payment came back");
  if (payment.user_uid !== user.piUid) throw new ApiError("forbidden", "payment_not_accepted");
  return payment;
}

function checkTerms(payment: PiPayment) {
  const { identifier: id, status, metadata } = payment;
  const kind = (metadata as { kind?: unknown } | null)?.kind;
  if (kind !== CONNECT_KIND) refuse(id, "not for connecting a wallet");
  if (payment.amount !== CONNECT_AMOUNT) refuse(id, `amount ${payment.amount}`);
  if (payment.direction !== "user_to_app") refuse(id, `direction ${payment.direction}`);
  if (payment.network !== network.passphrase) refuse(id, `network ${payment.network}`);
  if (status.cancelled || status.user_cancelled) refuse(id, "cancelled");
}

/** One wallet counts as one person, or a second account could vouch for the first. */
async function assertFree(db: Pick<Db, "select">, wallet: string, user: User) {
  const [holder] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.walletAddress, wallet), ne(users.id, user.id)))
    .limit(1);
  if (holder) throw new ApiError("conflict", "wallet_taken");
}

async function remember(db: Db, user: User, payment: PiPayment) {
  await db
    .insert(walletLinks)
    .values({
      userId: user.id,
      piPaymentId: payment.identifier,
      amount: String(payment.amount),
      network: PI_NETWORK,
    })
    .onConflictDoNothing();
}

/** Lets the person go on to their wallet. Nothing has been paid yet. */
export async function approveConnection(
  db: Db,
  user: User,
  id: string,
  pi: PiPayments = piPayments,
): Promise<void> {
  const payment = await loadOwn(user, id, pi);
  checkTerms(payment);
  // Pi may already name the wallet. Better to stop before the payment than after.
  if (payment.from_address) await assertFree(db, payment.from_address, user);
  await remember(db, user, payment);
  if (!payment.status.developer_approved) await pi.approve(id);
}

/** Finishes the payment with Pi, then takes the wallet that Pi says paid. */
export async function completeConnection(
  db: Db,
  user: User,
  id: string,
  txid?: string,
  pi: PiPayments = piPayments,
  now = new Date(),
): Promise<string> {
  let payment = await loadOwn(user, id, pi);
  checkTerms(payment);
  await remember(db, user, payment);
  if (!payment.status.developer_completed) {
    const paidIn = payment.transaction?.txid ?? txid;
    if (!paidIn) throw new ApiError("conflict", "payment_not_finished");
    // First, even if the wallet turns out to be taken: an unfinished payment
    // would block every later one this person makes.
    payment = await pi.complete(id, paidIn);
    if (payment.identifier !== id || payment.user_uid !== user.piUid) {
      refuse(id, "completed as another payment");
    }
    checkTerms(payment);
  }
  const { transaction, status, from_address: wallet } = payment;
  if (!status.developer_completed || !status.transaction_verified || !transaction?.verified) {
    throw new ApiError("conflict", "payment_not_finished");
  }
  if (!wallet || !PUBLIC_KEY.test(wallet)) refuse(id, "no usable wallet address");

  try {
    return await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(users)
        .where(and(eq(users.id, user.id), isNull(users.deletedAt)))
        .for("update");
      if (!current) throw new ApiError("unauthorized", "sign_in_required");
      const [link] = await tx.select().from(walletLinks).where(eq(walletLinks.piPaymentId, id));
      // An old payment sent again must not undo a later change of wallet.
      if (link?.linkedAt && current.walletAddress) return current.walletAddress;

      await assertFree(tx, wallet, user);
      await tx
        .update(users)
        .set({
          walletAddress: wallet,
          verifiedAt: current.verifiedAt ?? now,
          walletFirstSeenAt: current.walletAddress === wallet ? current.walletFirstSeenAt : null,
        })
        .where(eq(users.id, user.id));
      await tx
        .update(walletLinks)
        .set({ txid: transaction.txid, linkedAt: now })
        .where(eq(walletLinks.piPaymentId, id));
      return wallet;
    });
  } catch (error) {
    // Two accounts at the same moment: the database lets only one have it.
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    if ((cause as { code?: unknown } | null)?.code === "23505") {
      throw new ApiError("conflict", "wallet_taken");
    }
    throw error;
  }
}

/**
 * Clears a payment that was left halfway, say because the phone lost its
 * connection. Returns the wallet if the Pi had already been sent.
 */
export async function resumeConnection(
  db: Db,
  user: User,
  id: string,
  pi: PiPayments = piPayments,
  now = new Date(),
): Promise<string | null> {
  const payment = await loadOwn(user, id, pi);
  if (payment.transaction || payment.status.developer_completed) {
    return completeConnection(db, user, id, undefined, pi, now);
  }
  if (!payment.status.cancelled && !payment.status.user_cancelled) await pi.cancel(id);
  return null;
}

/** Best effort: a wallet's age helps spot brand-new accounts. */
export async function rememberWalletAge(db: Db, wallet: string) {
  try {
    const seen = await walletFirstSeen(wallet);
    if (seen) {
      await db
        .update(users)
        .set({ walletFirstSeenAt: seen })
        .where(eq(users.walletAddress, wallet));
    }
  } catch (error) {
    console.warn("[wallet] age lookup failed", error);
  }
}
