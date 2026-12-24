/**
 * What people can pay Amanah for, and exactly how much. Shared by the phone,
 * which asks for it, and the server, which refuses anything else.
 */
export const PRICES = {
  /** Shows that a wallet belongs to someone. */
  connect_wallet: 0.01,
  /** Amanah Pro for PRO_DAYS. Nothing renews by itself. */
  pro_month: 1,
} as const;
export type PaymentKind = keyof typeof PRICES;
export const PRO_DAYS = 30;

export type PaymentResult =
  { kind: "connect_wallet"; address: string } | { kind: "pro_month"; proUntil: string };

export interface WalletStatus {
  address: string | null;
  /** False until this deployment has its Pi API key. */
  open: boolean;
}

/** "GABCD…WXYZ" */
export const shortAddress = (address: string) => `${address.slice(0, 5)}…${address.slice(-4)}`;
