/**
 * The one small payment that shows a wallet belongs to someone. Shared by the
 * phone, which asks for it, and the server, which refuses anything else.
 */
export const CONNECT_AMOUNT = 0.01;
export const CONNECT_KIND = "connect_wallet";

export interface WalletStatus {
  address: string | null;
  /** False until this deployment has its Pi API key. */
  open: boolean;
}

/** "GABCD…WXYZ" */
export const shortAddress = (address: string) => `${address.slice(0, 5)}…${address.slice(-4)}`;
