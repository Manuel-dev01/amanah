import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { walletFirstSeen } from "@/lib/chain/horizon";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { creditEarlierPayments, recomputeSellers } from "@/lib/intents/service";
import { rewardInvite } from "@/lib/invites/service";
import { StrKey } from "@stellar/stellar-sdk";
import { network, PI_NETWORK } from "@/lib/pi/network";
import type { PiPayment } from "@/lib/pi/payments";
import { walletMark } from "@/lib/users/gone";
import type { Handler } from "./service";

/**
 * Connects a wallet by having its owner pay the app 0.01 Pi. Pi's own payment
 * record then names both the person and the wallet, so nothing the phone says
 * is trusted. On Mainnet a wallet needs Pi's identity check before it can pay,
 * which is why paying also gives the badge. On Testnet it proves only the
 * wallet, and the app labels people there as test accounts.
 */
const { users, walletLinks } = schema;
const PUBLIC_KEY = /^G[A-Z2-7]{55}$/;

/** One wallet counts as one person, or a second account could vouch for the first. */
async function assertFree(db: Pick<Db, "select">, wallet: string, user: User) {
  const [holder] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.walletAddress, wallet), ne(users.id, user.id)))
    .limit(1);
  if (holder) throw new ApiError("conflict", "wallet_taken");
}

/** Someone Pi knows under a new ID gets their old account back with their old wallet. */
export function assertExpected(user: Pick<User, "returnWallet">, wallet: string) {
  if (user.returnWallet && walletMark(wallet) !== user.returnWallet) {
    throw new ApiError("conflict", "earlier_wallet_needed");
  }
}

/** Takes the wallet that Pi says paid. */
async function settle(
  db: Db,
  user: User,
  { identifier: id, from_address: wallet }: PiPayment,
  txid: string,
  now: Date,
) {
  if (!wallet || !PUBLIC_KEY.test(wallet)) {
    console.warn(`[pay] payment ${id} has no usable wallet address`);
    throw new ApiError("invalid_request", "payment_not_accepted");
  }
  try {
    let sellers: string[] = [];
    const address = await db.transaction(async (tx) => {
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
      assertExpected(current, wallet);
      await tx
        .update(users)
        .set({
          walletAddress: wallet,
          returnWallet: null,
          verifiedAt: current.verifiedAt ?? now,
          walletFirstSeenAt: current.walletAddress === wallet ? current.walletFirstSeenAt : null,
        })
        .where(eq(users.id, user.id));
      await tx
        .update(walletLinks)
        .set({ txid, linkedAt: now })
        .where(eq(walletLinks.piPaymentId, id));
      await rewardInvite(tx, user.id, now);
      sellers = await creditEarlierPayments(tx, user, wallet);
      return wallet;
    });
    await recomputeSellers(db, sellers);
    return { kind: "connect_wallet" as const, address };
  } catch (error) {
    // Two accounts at the same moment: the database lets only one have it.
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    if ((cause as { code?: unknown } | null)?.code === "23505") {
      throw new ApiError("conflict", "wallet_taken");
    }
    throw error;
  }
}

export const walletPayment: Handler = {
  // Pi may already name the wallet. Better to stop before the payment than after.
  async beforeApproval(db, user, payment) {
    if (!payment.from_address) return;
    await assertFree(db, payment.from_address, user);
    assertExpected(user, payment.from_address);
  },
  async remember(db, user, payment) {
    await db
      .insert(walletLinks)
      .values({
        userId: user.id,
        piPaymentId: payment.identifier,
        amount: String(payment.amount),
        network: PI_NETWORK,
      })
      .onConflictDoNothing();
  },
  settle,
};

/**
 * Lets someone be paid before they have linked a wallet. The address is only
 * typed in, so buyers are told that. The address itself catches typing mistakes,
 * and Pi's blockchain says whether it's in use.
 */
export async function setPayoutAddress(
  db: Db,
  user: User,
  address: string | null,
  seenOn: typeof walletFirstSeen = walletFirstSeen,
): Promise<User> {
  if (address !== null) {
    // A typed address proves nothing, and buyers would see the old record beside it.
    if (user.returnWallet) throw new ApiError("conflict", "earlier_wallet_needed");
    if (!StrKey.isValidEd25519PublicKey(address) || address === network.appWallet) {
      throw new ApiError("invalid_request", "invalid_address");
    }
    let seen: Date | null;
    try {
      seen = await seenOn(address);
    } catch (error) {
      console.warn("[wallet] address lookup failed", error);
      throw new ApiError("upstream_unavailable", "chain_unavailable");
    }
    if (!seen) throw new ApiError("invalid_request", "address_unused");
  }
  const [saved] = await db
    .update(users)
    .set({ payoutAddress: address })
    .where(eq(users.id, user.id))
    .returning();
  return saved;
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
