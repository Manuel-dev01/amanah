"use client";

import type { Locale } from "@/i18n/routing";
import { insidePiHost, piReady, withTimeout, type PiAuthResult, type PiScope } from "@/lib/pi/sdk";
import { api, ApiFailure } from "./api";
import { forgetInvite, pendingInvite } from "./invite";
import { getSession, setSession } from "./session";
import { finishPaymentQuietly, noteUnfinished } from "./unfinished-payment";

export const SCOPES: PiScope[] = [
  "username",
  "payments",
  "wallet_address",
  "in_app_notifications",
  "preferred_language",
];

/** People read the consent screen before they approve it. */
const CONSENT_MS = 5 * 60_000;
const RECONFIRM_MS = 12 * 3_600_000;

let authenticated: Promise<PiAuthResult> | null = null;

/**
 * Pi's own sign-in, once per page load. The SDK forgets it on reload, and its
 * wallet calls fail without it, so call this before using `Pi.Wallet`.
 */
export function authenticateWithPi(): Promise<PiAuthResult> {
  if (authenticated) return authenticated;
  const attempt = (async () => {
    if (!insidePiHost()) throw new ApiFailure(0, "pi_browser_required");
    const pi = await piReady();
    try {
      return await withTimeout(
        "Pi.authenticate",
        // Pi looks for one in the background, so this can come after sign-in.
        pi.authenticate(SCOPES, (payment) => {
          noteUnfinished(payment);
          finishPaymentQuietly();
        }),
        CONSENT_MS,
      );
    } catch (error) {
      const cancelled = error instanceof Error && /cancel/i.test(error.message);
      if (cancelled) throw new ApiFailure(0, "sign_in_cancelled");
      throw error;
    }
  })();
  authenticated = attempt;
  attempt.catch(() => {
    if (authenticated === attempt) authenticated = null; // Lets the person try again.
  });
  return attempt;
}

export async function signIn(locale: Locale): Promise<void> {
  const { accessToken } = await authenticateWithPi();
  let signedIn: { token: string; username: string };
  try {
    signedIn = await api("/api/auth", {
      method: "POST",
      json: { accessToken, locale, invitedBy: pendingInvite() },
    });
  } catch (error) {
    // Refused, so trying again has to ask Pi for a new answer.
    if (error instanceof ApiFailure && error.status >= 400 && error.status < 500) {
      authenticated = null;
    }
    throw error;
  }
  const { token, username } = signedIn;
  forgetInvite();
  setSession({ token, username, confirmedAt: Date.now() });
  finishPaymentQuietly();
}

/**
 * On each visit, for someone already signed in: tells the SDK who they are, and
 * renews our session if it's getting old or a different Pi account is open.
 */
export async function resumeSignIn(locale: Locale): Promise<void> {
  const session = getSession();
  if (!session || !insidePiHost()) return;
  const { user } = await authenticateWithPi();
  const sameUser = user.username === undefined || user.username === session.username;
  if (!sameUser || Date.now() - session.confirmedAt > RECONFIRM_MS) await signIn(locale);
}

export async function signOut(): Promise<void> {
  try {
    await api("/api/auth", { method: "DELETE" });
  } finally {
    setSession(null);
  }
}
