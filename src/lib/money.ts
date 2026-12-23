/**
 * Pi amounts have 7 decimal places. They are handled as integer stroops
 * (1 Pi = 10,000,000 stroops) so comparisons against the chain are exact.
 */
const SCALE = 7;
const UNIT = 10_000_000n;
/** Largest amount Horizon can represent (signed 64-bit stroops). */
const MAX_STROOPS = 9_223_372_036_854_775_807n;

export function toStroops(amount: string): bigint {
  const match = /^(\d{1,12})(?:\.(\d{1,7}))?$/.exec(amount.trim());
  if (!match) throw new RangeError(`Invalid Pi amount: ${amount}`);
  const stroops = BigInt(match[1]) * UNIT + BigInt((match[2] ?? "").padEnd(SCALE, "0"));
  if (stroops > MAX_STROOPS) throw new RangeError(`Pi amount too large: ${amount}`);
  return stroops;
}

export function fromStroops(stroops: bigint): string {
  const whole = stroops / UNIT;
  const fraction = (stroops % UNIT).toString().padStart(SCALE, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

/** Canonical form without trailing zeros: "10.5000000" becomes "10.5". */
export function normalizeAmount(amount: string): string {
  return fromStroops(toStroops(amount));
}

export function isPositiveAmount(amount: string): boolean {
  try {
    return toStroops(amount) > 0n;
  } catch {
    return false;
  }
}
