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
  | { kind: "settled"; payment: P }
  | { kind: "underpaid"; payment: P; received: string }
  | { kind: "none" };

/** Allows for clock drift between our server and ledger close times. */
const CLOCK_SKEW_MS = 60_000;

/**
 * Finds the payment that settles an intent. The memo says which intent, the
 * destination and amount say whether it was honoured. Paying more than asked
 * settles; paying less is reported so both people can see what happened.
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

  const settled = candidates.find((p) => toStroops(p.amount) >= asked);
  if (settled) return { kind: "settled", payment: settled };

  const largest = candidates.reduce<P | null>(
    (best, p) => (!best || toStroops(p.amount) > toStroops(best.amount) ? p : best),
    null,
  );
  return largest
    ? { kind: "underpaid", payment: largest, received: fromStroops(toStroops(largest.amount)) }
    : { kind: "none" };
}
