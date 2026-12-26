/** Someone to look up, instead of a message to read. */
export type Lookup = { name: string } | { wallet: string };

const WALLET = /(?<![A-Za-z0-9])G[A-Z2-7]{55}(?![A-Za-z0-9])/;
const NAME = /^@?([A-Za-z0-9_][A-Za-z0-9_.-]{1,59})$/;
/** "minepi-wallet.com" is a link to check, not a person. */
const HOST = /\.[a-z]{2,}$/i;

/** When all they pasted is a Pi name or a wallet address. */
export function lookupIn(text: string): Lookup | null {
  const word = text.trim();
  if (/^G[A-Z2-7]{55}$/i.test(word)) return { wallet: word.toUpperCase() };
  const name = NAME.exec(word)?.[1];
  if (!name || !/[A-Za-z]/.test(name) || (HOST.test(name) && !word.startsWith("@"))) return null;
  return { name };
}

/** The first wallet address inside a longer message. */
export const walletIn = (text: string): string | null => WALLET.exec(text)?.[0] ?? null;
