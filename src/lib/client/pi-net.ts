"use client";

import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { insidePiApp, insidePiHost, piReady, withTimeout } from "@/lib/pi/sdk";

/**
 * Whether someone can go on inside the app. On PiNet, Pi itself offers the
 * download of Pi Browser. Any other browser has to be told how to get in.
 */
export async function reachPiBrowser(): Promise<"inside" | "offered" | "outside"> {
  // Known without asking Pi, whose script may still be loading.
  if (insidePiApp()) return "inside";
  if (!insidePiHost()) return devPersonasEnabled() ? "inside" : "outside";
  try {
    const pi = await piReady(12_000);
    const { hostApp } = await withTimeout("Host info", pi.getPiHostAppInfo(), 5000);
    if (hostApp !== "pi-net") return "inside";
    await pi.showDownloadPiBrowserModal();
    return "offered";
  } catch (error) {
    console.warn("[pi-net]", error);
    return "outside";
  }
}
