import { PI_NETWORK, type PiNetwork } from "./network";

/**
 * Opens Pi Wallet with the payment filled in, so the buyer only checks and
 * sends it. This is the address inside Pi Wallet's own QR codes. Pi doesn't
 * document it: read from the wallet's public code on 2026-12-25, where the
 * address and amount (up to 7 decimals) also survive unlocking. `host_network`
 * only counts while the wallet is locked, and a memo can't be passed.
 */
export function walletLink(
  { address, amount }: { address: string; amount: string },
  network: PiNetwork = PI_NETWORK,
): string {
  const query = new URLSearchParams({ publicKey: address, amount, host_network: network });
  return `https://wallet.pinet.com/pay-request?${query}`;
}
