"use client";

import { useEffect } from "react";
import Script from "next/script";
import { useLocale } from "next-intl";
import { resumeSignIn } from "@/lib/client/pi-sign-in";
import { PI_SDK_URL, piScriptFailed, startPi } from "@/lib/pi/sdk";

/**
 * Loads the Pi SDK and calls Pi.init on every page. Pi.init is also what
 * reports usage to Pi, so this must stay in the root layout. The SDK is over
 * 1 MB, so it loads after hydration instead of holding up the first paint.
 */
export function PiBoot() {
  const locale = useLocale();
  useEffect(() => {
    // Quiet: if it fails, the person keeps the session they already have.
    resumeSignIn(locale).catch((error) => console.warn("[sign-in] resume failed", error));
  }, [locale]);
  return (
    <Script
      src={PI_SDK_URL}
      strategy="afterInteractive"
      onReady={startPi}
      onError={piScriptFailed}
    />
  );
}
