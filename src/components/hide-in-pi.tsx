"use client";

import { INSIDE_PI_APP_TEXT } from "@/lib/pi/sdk";

/**
 * Keeps the landing page from flashing up inside the Pi Sandbox. Pi Browser
 * itself never gets this page: see `proxy.ts`.
 *
 * Only the server's copy is a script. Browsers never run one that React adds
 * later, and React complains about it, so there it is plain text.
 */
const text = `${INSIDE_PI_APP_TEXT}&&document.documentElement.classList.add("in-pi")`;

export function HideInPi() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: text }}
    />
  );
}
