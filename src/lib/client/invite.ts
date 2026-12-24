"use client";

const KEY = "amanah.invite";
const KEEP_MS = 30 * 86_400_000;

/**
 * Whose link or shop page brought this person here, kept on the phone until
 * their first sign-in. A real invite wins over a shop page they just looked at.
 */
export function rememberInvite(username: string, explicit: boolean) {
  try {
    if (!explicit && pendingInvite()) return;
    localStorage.setItem(KEY, JSON.stringify({ username, at: Date.now() }));
  } catch {
    // Storage is blocked in some frames. The invite is lost, joining still works.
  }
}

export function pendingInvite(): string | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
      username?: unknown;
      at?: unknown;
    } | null;
    const fresh = Date.now() - Number(saved?.at) < KEEP_MS;
    return fresh && typeof saved?.username === "string" ? saved.username : undefined;
  } catch {
    return undefined;
  }
}

export function forgetInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored then.
  }
}
