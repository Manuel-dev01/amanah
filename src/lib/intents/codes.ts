/** No 0/O, 1/I/L or U: people type these codes by hand on Path B. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export const MEMO_PREFIX = "AMN-";
export const SHORT_CODE_LENGTH = 6;
const INTENT_ID_LENGTH = 12;

function randomCode(length: number): string {
  let out = "";
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      // Rejection sampling keeps every character equally likely.
      if (byte < 240 && out.length < length) out += ALPHABET[byte % ALPHABET.length];
    }
  }
  return out;
}

export const newShortCode = () => randomCode(SHORT_CODE_LENGTH);
export const newIntentId = () => randomCode(INTENT_ID_LENGTH);
export const memoFor = (shortCode: string) => `${MEMO_PREFIX}${shortCode}`;

export function isIntentId(value: string): boolean {
  return value.length === INTENT_ID_LENGTH && [...value].every((c) => ALPHABET.includes(c));
}

/**
 * Reads the short code out of an on-chain memo. Tolerates what people do when
 * they retype it: lower case, spaces, or a missing hyphen.
 */
export function shortCodeFromMemo(memo: string | null | undefined): string | null {
  if (!memo) return null;
  const compact = memo.toUpperCase().replace(/[\s\-–—_]/g, "");
  if (!compact.startsWith("AMN")) return null;
  const code = compact.slice(3);
  return code.length === SHORT_CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c))
    ? code
    : null;
}

/** Exactly the form we generate. Stricter than what the watcher tolerates. */
export const isMemo = (value: string) =>
  value.startsWith(MEMO_PREFIX) && value === memoFor(shortCodeFromMemo(value) ?? "");
