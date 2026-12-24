import { locales } from "@/i18n/routing";
import { isIntentId, shortCodeFromMemo } from "./codes";

const LANGUAGE = new RegExp(`^/(?:${locales.join("|")})(?=/)`);

export type ScanResult =
  | { kind: "intent"; id: string }
  | { kind: "code"; code: string }
  /** Someone's record, shop address or invite. */
  | { kind: "page"; path: string }
  | { kind: "unknown" };

/**
 * Reads a scanned or typed value. Only our own links count. A bare
 * wallet address is refused on purpose: paying one skips every check here.
 */
export function parseScan(raw: string, ownOrigins: readonly string[]): ScanResult {
  const value = raw.trim();
  const code = shortCodeFromMemo(value) ?? shortCodeFromMemo(`AMN-${value}`);
  if (code) return { kind: "code", code };
  if (isIntentId(value.toUpperCase())) return { kind: "intent", id: value.toUpperCase() };
  try {
    const url = new URL(value);
    if (!ownOrigins.includes(url.origin)) return { kind: "unknown" };
    // Without the language: people keep reading in their own.
    const path = url.pathname.replace(LANGUAGE, "").replace(/\/$/, "");
    const id = /^\/i\/([A-Z0-9]+)$/.exec(path)?.[1];
    if (id && isIntentId(id)) return { kind: "intent", id };
    if (/^\/(?:u|s|join)\/[\w.%-]+$/.test(path)) return { kind: "page", path };
  } catch {
    // Not a link.
  }
  return { kind: "unknown" };
}
