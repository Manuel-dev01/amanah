import { defineRouting } from "next-intl/routing";

export const locales = ["en", "pcm", "vi", "id", "tl", "ko", "hi"] as const;
export type Locale = (typeof locales)[number];

/** Each language by its own name. */
export const LANGUAGES: Record<Locale, string> = {
  en: "English",
  pcm: "Naijá Pidgin",
  vi: "Tiếng Việt",
  id: "Bahasa Indonesia",
  tl: "Filipino",
  ko: "한국어",
  hi: "हिन्दी",
};

/** What to call each language when asking the AI to write in it. */
export const LANGUAGE_IN_ENGLISH: Record<Locale, string> = {
  en: "English",
  pcm: "Nigerian Pidgin",
  vi: "Vietnamese",
  id: "Indonesian",
  tl: "Filipino (everyday Taglish)",
  ko: "Korean",
  hi: "Hindi (Devanagari)",
};

export const routing = defineRouting({
  locales,
  defaultLocale: "en",
  // The locale lives in the URL, not a cookie: iOS drops cookies inside the Pi
  // Browser frame, and a shared trust page should open in the sharer's language.
  localePrefix: "as-needed",
  localeCookie: false,
});
