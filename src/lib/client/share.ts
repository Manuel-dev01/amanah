"use client";

import { insidePiHost, piReady, withTimeout } from "@/lib/pi/sdk";

/** Where links people share should point. */
export const publicOrigin = () =>
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || window.location.origin;

/** This very page, so opening it in Pi Browser leads to the same place. */
export const publicPage = () => {
  const path = window.location.pathname;
  return publicOrigin() + (/^\/\w*\/?$/.test(path) ? "" : path);
};

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    // Embedded frames often block the clipboard. Pi Browser has its own way in.
    if (!insidePiHost()) throw error;
    const pi = await piReady(5000);
    await withTimeout("Copy", pi.copyText(text), 5000);
  }
}

/** Closing the share sheet is a choice, not a failure. */
export const wasDismissed = (error: unknown) =>
  error instanceof DOMException && error.name === "AbortError";

/** Opens the phone's share sheet, or copies the text where there isn't one. */
export async function shareText(title: string, text: string): Promise<"shared" | "copied"> {
  try {
    if (insidePiHost()) {
      const pi = await piReady(5000);
      await pi.openShareDialog(title, text);
      return "shared";
    }
    if (navigator.share) {
      await navigator.share({ title, text });
      return "shared";
    }
  } catch (error) {
    if (wasDismissed(error)) return "shared";
    console.warn("[share]", error);
  }
  await copyText(text);
  return "copied";
}
