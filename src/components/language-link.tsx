"use client";

import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { rememberLanguage } from "@/lib/client/language";

/** The home page in another language, which is then the one they get next time. */
export function LanguageLink({
  locale,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "locale" | "lang" | "onClick"> & {
  locale: Locale;
}) {
  return (
    <Link
      href="/"
      locale={locale}
      lang={locale}
      onClick={() => rememberLanguage(locale)}
      {...props}
    />
  );
}
