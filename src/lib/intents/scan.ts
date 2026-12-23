import { isIntentId, shortCodeFromMemo } from "./codes";

export type ScanResult =
  { kind: "intent"; id: string } | { kind: "code"; code: string } | { kind: "unknown" };

/**
 * Reads a scanned or typed value. Only our own payment links count. A bare
 * wallet address is refused on purpose: paying one skips every check here.
 */
export function parseScan(raw: string, ownOrigins: readonly string[]): ScanResult {
  const value = raw.trim();
  const code = shortCodeFromMemo(value) ?? shortCodeFromMemo(`AMN-${value}`);
  if (code) return { kind: "code", code };
  if (isIntentId(value.toUpperCase())) return { kind: "intent", id: value.toUpperCase() };
  try {
    const url = new URL(value);
    const id = /^\/(?:(?:vi|id|en)\/)?i\/([A-Z0-9]+)\/?$/.exec(url.pathname)?.[1];
    if (id && isIntentId(id) && ownOrigins.includes(url.origin)) return { kind: "intent", id };
  } catch {
    // Not a link.
  }
  return { kind: "unknown" };
}
