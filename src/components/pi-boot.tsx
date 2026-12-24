"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { getSession } from "@/lib/client/session";
import { insidePiHost, loadPi } from "@/lib/pi/sdk";

/**
 * Loads the Pi SDK and calls Pi.init on every page. Pi.init is also what
 * reports usage to Pi, so this must stay in the root layout.
 */
export function PiBoot() {
  const locale = useLocale();
  useEffect(loadPi, []);
  useEffect(() => {
    // Only someone signed in needs this code, and it has to wait for the SDK anyway.
    if (!getSession() || !insidePiHost()) return;
    // Quiet: if it fails, the person keeps the session they already have.
    import("@/lib/client/pi-sign-in")
      .then(({ resumeSignIn }) => resumeSignIn(locale))
      .catch((error) => console.warn("[sign-in] resume failed", error));
  }, [locale]);
  return null;
}
