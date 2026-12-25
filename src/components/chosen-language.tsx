"use client";

import { useEffect } from "react";
import { hasLocale, useLocale } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { chosenLanguage } from "@/lib/client/language";

/**
 * Pi opens Amanah at "/", where the server can only guess the language from the
 * phone. Someone who picked another one gets that one.
 */
export function ChosenLanguage() {
  const router = useRouter();
  const current = useLocale();
  useEffect(() => {
    const chosen = chosenLanguage();
    if (window.location.pathname !== "/") return;
    if (hasLocale(routing.locales, chosen) && chosen !== current) {
      router.replace("/", { locale: chosen });
    }
  }, [router, current]);
  return null;
}
