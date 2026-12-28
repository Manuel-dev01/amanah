/**
 * What people can pay Amanah for, and exactly how much. Shared by the phone,
 * which asks for it, and the server, which refuses anything else.
 */
export const PRICES = {
  /** Shows that a wallet belongs to someone. */
  connect_wallet: 0.01,
  /** Amanah Pro for PRO_DAYS, once. Also the price of a month that renews by itself. */
  pro_month: 1,
} as const;
export type PaymentKind = keyof typeof PRICES;
export const PRO_DAYS = 30;

export type PaymentResult =
  { kind: "connect_wallet"; address: string } | { kind: "pro_month"; proUntil: string };

/** Our plan in Pi's subscription contract. */
export interface RenewalPlan {
  serviceId: string;
  /** The most months one approval can cover. */
  months: number;
}

/** Someone's Pro that renews by itself. */
export interface Renewal {
  subId: string;
  /** The wallet it is paid from, which may not be their current one. */
  wallet: string;
  /** False once they stopped it: Pro then ends at `endsAt`. */
  on: boolean;
  endsAt: string;
  monthsLeft: number;
  /** The next month needs their approval first. */
  needsApproval: boolean;
}

export interface WalletStatus {
  /** The wallet they showed to be theirs by paying from it. */
  address: string | null;
  /** The address they typed in to be paid at, when they have no linked wallet. */
  payout: string | null;
  /** They came back under a new Pi ID, and need to link the wallet they had. */
  returning: boolean;
  /** False until this deployment has its Pi API key. */
  open: boolean;
}

/** "GABCD…WXYZ" */
export const shortAddress = (address: string) => `${address.slice(0, 5)}…${address.slice(-4)}`;
