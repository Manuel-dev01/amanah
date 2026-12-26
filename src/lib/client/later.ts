"use client";

const KEY = "amanah.later";
/** Long enough not to nag, short enough to ask again the next day. */
const LATER_MS = 12 * 60 * 60_000;

function read(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return value && typeof value === "object" ? (value as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** Which "Did it arrive?" questions this person put off on this device. */
export function putOff(now = Date.now()): string[] {
  return Object.entries(read())
    .filter(([, until]) => until > now)
    .map(([id]) => id);
}

export function askLater(tradeId: string, now = Date.now()) {
  const kept = Object.entries(read()).filter(([, until]) => until > now);
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...Object.fromEntries(kept), [tradeId]: now + LATER_MS }),
    );
  } catch {
    // Storage is blocked in some frames. They are just asked again sooner.
  }
}
