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
  /** They linked that wallet. Otherwise it's only what they typed in. */
  payerLinked?: boolean;
  /** This is the only request they have open with this wallet. */
  payerAlone?: boolean;
  /** A payment the seller said isn't this buyer's. */
  offerRefused?: string | null;
  createdAt: Date;
}

export interface MatchablePayment {
  from: string;
  to: string;
  amount: string;
  memo: string | null;
  createdAt: Date;
  txHash?: string;
}

export type MatchResult<P> =
  | { kind: "settled"; payment: P }
  /** It fits, but only the buyer's word ties it to them. */
  | { kind: "offered"; payment: P }
  | { kind: "underpaid"; received: string }
  | { kind: "none" };

/** Allows for clock drift between our server and ledger close times. */
const CLOCK_SKEW_MS = 60_000;
/**
 * Much less where only the amount or the wallet names the request. Otherwise
 * someone could see a stranger's payment arrive and quickly make a request
 * that fits it. A memo can't be known before its request exists.
 */
const SILENT_SKEW_MS = 2_000;

/**
 * Finds the payment that settles an intent. The memo says which intent, the
 * destination and amount say whether it was honoured. Several payments from one
 * wallet add up, so a buyer who sent too little can send the rest. Payments
 * from different wallets don't: a trade has one buyer.
 *
 * Most people leave the memo out. Then the uneven amount says which intent it
 * was, or else the wallet of the one buyer who took it on. A wallet they only
 * typed in could be anyone's, so then the seller has to confirm it. From one
 * they linked it may be a little more than asked: "just send a round 5" must
 * not keep a sale off the record. A memo that names another intent is always
 * believed.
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
  const silent = arrived.filter(
    (p) =>
      shortCodeFromMemo(p.memo) === null &&
      p.createdAt.getTime() >= intent.createdAt.getTime() - SILENT_SKEW_MS,
  );
  const exact = silent.find((p) => toStroops(p.amount) === uneven);
  if (exact) return { kind: "settled", payment: exact };
  const theirs = silent.filter((p) => p.from === intent.payer);
  if (intent.payerLinked) {
    const payment = theirs.find((p) => {
      const sum = toStroops(p.amount);
      return sum === asked || (intent.payerAlone && sum > asked && sum * 10n <= asked * 11n);
    });
    if (payment) return { kind: "settled", payment };
  } else {
    const payment = theirs.find(
      (p) => toStroops(p.amount) === asked && p.txHash !== intent.offerRefused,
    );
    if (payment) return { kind: "offered", payment };
  }
  return most > 0n ? { kind: "underpaid", received: fromStroops(most) } : { kind: "none" };
}
