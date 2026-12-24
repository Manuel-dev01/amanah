import type { Locale } from "./routing";

// Apart from `routing`, which every page loads.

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
