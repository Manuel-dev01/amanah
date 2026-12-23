"use client";

import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

const NAMES = { en: "English", vi: "Tiếng Việt", id: "Bahasa Indonesia" };

export function LanguagePicker() {
  const t = useTranslations("Settings");
  const current = useLocale();
  return (
    <section>
      <h2 className="mb-3 text-xl font-extrabold tracking-tight">{t("language")}</h2>
      <ul className="bg-card divide-y rounded-xl">
        {routing.locales.map((locale) => (
          <li key={locale}>
            <Link
              href="/settings"
              locale={locale}
              lang={locale}
              aria-current={locale === current ? "true" : undefined}
              className="flex min-h-14 items-center justify-between px-4 font-semibold"
            >
              {NAMES[locale]}
              {locale === current && <Check className="text-primary size-5" aria-hidden />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
