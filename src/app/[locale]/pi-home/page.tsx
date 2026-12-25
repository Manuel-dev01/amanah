import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { use } from "react";
import { BackToHome } from "@/components/back-to-home";
import { ChosenLanguage } from "@/components/chosen-language";
import { PiHome } from "@/components/pi-home";
import { Splash } from "@/components/splash";
import { routing } from "@/i18n/routing";

export const metadata = { robots: { index: false } };

/** What Pi Browser gets at "/": the app without the landing page. See `proxy.ts`. */
export default function PiHomePage({ params }: PageProps<"/[locale]/pi-home">) {
  const { locale } = use(params);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <>
      <ChosenLanguage />
      <PiHome
        splash={
          <>
            <Splash />
            <BackToHome />
          </>
        }
      />
    </>
  );
}
