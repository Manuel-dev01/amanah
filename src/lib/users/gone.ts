import { createHash } from "node:crypto";

/** Stands in for text and addresses that someone deleted. */
export const GONE = "deleted";

/**
 * What stays of a paying wallet after "Delete my data". The same wallet always
 * gives the same mark, so it can't come back as another buyer. The payment
 * itself is public on Pi's blockchain either way.
 */
export const walletMark = (address: string) =>
  `${GONE}:${createHash("sha256").update(`amanah-wallet:${address}`).digest("hex")}`;

/** Compares a wallet that is still known with one that was deleted. */
export function markOf(wallet: string): string | null {
  // Deleted before marks existed: nobody can tell any more whose it was.
  if (wallet === GONE) return null;
  return wallet.startsWith(`${GONE}:`) ? wallet : walletMark(wallet);
}
