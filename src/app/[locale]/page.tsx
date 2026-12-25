import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { ChosenLanguage } from "@/components/chosen-language";
import { HideInPi } from "@/components/hide-in-pi";
import { Home } from "@/components/home";
import { Splash } from "@/components/splash";
import { Landing } from "@/components/landing/landing";
import { routing } from "@/i18n/routing";

export default function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = use(params);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <>
      <HideInPi />
      <ChosenLanguage />
      <Home
        landing={
          <>
            <div className="pi-splash">
              <Splash />
            </div>
            <Landing />
          </>
        }
      />
    </>
  );
}
