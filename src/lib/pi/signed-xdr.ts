/**
 * Pulls the signed transaction out of Pi.Wallet.signTransaction's answer. Its
 * shape isn't documented; spike S1 records the real one.
 */
export function signedXdrFrom(response: unknown): string | null {
  if (typeof response === "string") return response || null;
  if (response && typeof response === "object") {
    for (const key of ["signedXdr", "signed_xdr", "signedTransaction", "xdr"]) {
      const value = (response as Record<string, unknown>)[key];
      if (typeof value === "string" && value) return value;
    }
  }
  return null;
}
