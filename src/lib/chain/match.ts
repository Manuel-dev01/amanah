import { shortCodeFromMemo } from "@/lib/intents/codes";
import { fromStroops, toStroops } from "@/lib/money";

export interface MatchableIntent {
  shortCode: string;
  sellerWallet: string;
  amount: string;
  /** The asked amount with its own uneven part. */
  payAmount?: string | null;
  /**
   * The wallet this buyer pays from, when we know it and they have no other
   * request like this one open.
   */
  payer?: string | null;
  createdAt: Date;
}

export interface MatchablePayment {
  from: string;
  to: string;
  amount: string;
  memo: string | null;
  createdAt: Date;
}

export type MatchResult<P> =
  { kind: "settled"; payment: P } | { kind: "underpaid"; received: string } | { kind: "none" };

/** Allows for clock drift between our server and ledger close times. */
const CLOCK_SKEW_MS = 60_000;

/**
 * Finds the payment that settles an intent. The memo says which intent, the
 * destination and amount say whether it was honoured. Several payments from one
 * wallet add up, so a buyer who sent too little can send the rest. Payments
 * from different wallets don't: a trade has one buyer.
 *
 * Most people leave the memo out. Then the uneven amount says which intent it
 * was, or else the wallet of the one buyer who took it on. Both must be exact,
 * and a memo that names another intent is always believed.
 *
 * A settled match carries the last payment, with the total as its amount.
 */
export function matchPayment<P extends MatchablePayment>(
  intent: MatchableIntent,
  payments: readonly P[],
): MatchResult<P> {
  const asked = toStroops(intent.amount);
  const earliest = intent.createdAt.getTime() - CLOCK_SKEW_MS;
  const arrived = payments
    .filter((p) => p.to === intent.sellerWallet && p.createdAt.getTime() >= earliest)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const candidates = arrived.filter((p) => shortCodeFromMemo(p.memo) === intent.shortCode);

  const totals = new Map<string, bigint>();
  let most = 0n;
  for (const payment of candidates) {
    const total = (totals.get(payment.from) ?? 0n) + toStroops(payment.amount);
    if (total >= asked) {
      return { kind: "settled", payment: { ...payment, amount: fromStroops(total) } };
    }
    totals.set(payment.from, total);
    if (total > most) most = total;
  }

  const uneven = intent.payAmount ? toStroops(intent.payAmount) : null;
  const silent = arrived.filter((p) => shortCodeFromMemo(p.memo) === null);
  const payment =
    silent.find((p) => toStroops(p.amount) === uneven) ??
    silent.find((p) => p.from === intent.payer && toStroops(p.amount) === asked);
  if (payment) return { kind: "settled", payment };
  return most > 0n ? { kind: "underpaid", received: fromStroops(most) } : { kind: "none" };
}
