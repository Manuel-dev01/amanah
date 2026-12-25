"use client";

import type { Locale } from "@/i18n/routing";

const KEY = "amanah.language";

/**
 * The language someone picked, for when they open Amanah without one in the
 * address. Kept on the phone: iOS drops cookies inside the Pi Browser frame.
 */
export function rememberLanguage(locale: Locale) {
  try {
    localStorage.setItem(KEY, locale);
  } catch {
    // Private browsing. The address still has it for this visit.
  }
}

export function chosenLanguage(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
