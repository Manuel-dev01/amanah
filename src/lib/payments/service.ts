import "server-only";
import { ApiError } from "@/lib/api/errors";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { network, PI_NETWORK } from "@/lib/pi/network";
import { piPayments, type PiPayment, type PiPayments } from "@/lib/pi/payments";
import { hasPiApiKey } from "@/lib/pi/platform";
import { proPayment } from "./pro";
import { PRICES, type PaymentKind, type PaymentResult, type WalletStatus } from "./terms";
import { walletPayment } from "./wallet";

/**
 * Payments from a person to Amanah, through Pi's payment flow. What was paid,
 * by whom and for what all comes from Pi's server, never from the phone.
 *
 * Pi's SDK repeats a step that is slow, so each one is safe to run twice.
 */
export interface Handler {
  beforeApproval?(db: Db, user: User, payment: PiPayment): Promise<void>;
  /** Keeps the payment's ID before anything can go wrong. */
  remember(db: Db, user: User, payment: PiPayment): Promise<void>;
  /** Gives the person what they paid for. Called again for the same payment. */
  settle(db: Db, user: User, payment: PiPayment, txid: string, now: Date): Promise<PaymentResult>;
}
const HANDLERS: Record<PaymentKind, Handler> = {
  connect_wallet: walletPayment,
  pro_month: proPayment,
};

/**
 * Whether people can pay Amanah here. On Mainnet the app needs an incoming
 * wallet in Pi's console first, so it stays closed until PAYMENTS_OPEN is "1".
 */
export function paymentsOpen(): boolean {
  if (PI_NETWORK === "mainnet" && process.env.PAYMENTS_OPEN !== "1") return false;
  return hasPiApiKey() || devPersonasEnabled();
}

export const walletStatus = (
  user: Pick<User, "walletAddress" | "payoutAddress" | "returnWallet">,
): WalletStatus => ({
  address: user.walletAddress,
  payout: user.walletAddress ? null : user.payoutAddress,
  returning: user.returnWallet !== null,
  open: paymentsOpen(),
});

function refuse(id: string, why: string): never {
  console.warn(`[pay] payment ${id} refused: ${why}`);
  throw new ApiError("invalid_request", "payment_not_accepted");
}

async function loadOwn(user: User, id: string, pi: PiPayments): Promise<PiPayment> {
  const payment = await pi.get(id);
  if (payment.identifier !== id) refuse(id, "another payment came back");
  if (payment.user_uid !== user.piUid) throw new ApiError("forbidden", "payment_not_accepted");
  return payment;
}

function checkTerms(payment: PiPayment): PaymentKind {
  const { identifier: id, status, metadata } = payment;
  const kind = (metadata as { kind?: unknown } | null)?.kind;
  if (typeof kind !== "string" || !Object.hasOwn(PRICES, kind)) refuse(id, "unknown purpose");
  if (payment.amount !== PRICES[kind as PaymentKind]) refuse(id, `amount ${payment.amount}`);
  if (payment.direction !== "user_to_app") refuse(id, `direction ${payment.direction}`);
  if (payment.network !== network.passphrase) refuse(id, `network ${payment.network}`);
  if (status.cancelled || status.user_cancelled) refuse(id, "cancelled");
  return kind as PaymentKind;
}

/** Lets the person go on to their wallet. Nothing has been paid yet. */
export async function approvePayment(
  db: Db,
  user: User,
  id: string,
  pi: PiPayments = piPayments,
): Promise<void> {
  const payment = await loadOwn(user, id, pi);
  const handler = HANDLERS[checkTerms(payment)];
  await handler.beforeApproval?.(db, user, payment);
  await handler.remember(db, user, payment);
  if (!payment.status.developer_approved) await pi.approve(id);
}

/** Finishes the payment with Pi, then hands over what it was for. */
export async function completePayment(
  db: Db,
  user: User,
  id: string,
  txid?: string,
  pi: PiPayments = piPayments,
  now = new Date(),
): Promise<PaymentResult> {
  let payment = await loadOwn(user, id, pi);
  const kind = checkTerms(payment);
  await HANDLERS[kind].remember(db, user, payment);
  if (!payment.status.developer_completed) {
    const paidIn = payment.transaction?.txid ?? txid;
    if (!paidIn) throw new ApiError("conflict", "payment_not_finished");
    // First, whatever happens next: an unfinished payment would block every
    // later one this person makes.
    payment = await pi.complete(id, paidIn);
    if (payment.identifier !== id || payment.user_uid !== user.piUid) {
      refuse(id, "completed as another payment");
    }
    if (checkTerms(payment) !== kind) refuse(id, "its purpose changed");
  }
  const { transaction, status } = payment;
  if (!status.developer_completed || !status.transaction_verified || !transaction?.verified) {
    throw new ApiError("conflict", "payment_not_finished");
  }
  return HANDLERS[kind].settle(db, user, payment, transaction.txid, now);
}

/**
 * Clears a payment that was left halfway, say because the phone lost its
 * connection. Returns what it bought if the Pi had already been sent.
 */
export async function resumePayment(
  db: Db,
  user: User,
  id: string,
  pi: PiPayments = piPayments,
  now = new Date(),
): Promise<PaymentResult | null> {
  const payment = await loadOwn(user, id, pi);
  if (payment.transaction || payment.status.developer_completed) {
    return completePayment(db, user, id, undefined, pi, now);
  }
  if (!payment.status.cancelled && !payment.status.user_cancelled) await pi.cancel(id);
  return null;
}
