import { defineRouting } from "next-intl/routing";

export const locales = ["en", "pcm", "vi", "id", "tl", "ko", "hi"] as const;
export type Locale = (typeof locales)[number];

export const routing = defineRouting({
  locales,
  defaultLocale: "en",
  // The locale lives in the URL, not a cookie: iOS drops cookies inside the Pi
  // Browser frame, and a shared trust page should open in the sharer's language.
  localePrefix: "as-needed",
  localeCookie: false,
});
