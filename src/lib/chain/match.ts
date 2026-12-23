import { shortCodeFromMemo } from "@/lib/intents/codes";
import { fromStroops, toStroops } from "@/lib/money";

export interface MatchableIntent {
  shortCode: string;
  sellerWallet: string;
  amount: string;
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
 * A settled match carries the last payment, with the total as its amount.
 */
export function matchPayment<P extends MatchablePayment>(
  intent: MatchableIntent,
  payments: readonly P[],
): MatchResult<P> {
  const asked = toStroops(intent.amount);
  const earliest = intent.createdAt.getTime() - CLOCK_SKEW_MS;
  const candidates = payments
    .filter(
      (p) =>
        p.to === intent.sellerWallet &&
        shortCodeFromMemo(p.memo) === intent.shortCode &&
        p.createdAt.getTime() >= earliest,
    )
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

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
  return most > 0n ? { kind: "underpaid", received: fromStroops(most) } : { kind: "none" };
}
