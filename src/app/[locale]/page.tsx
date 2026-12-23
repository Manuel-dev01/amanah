import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { Home } from "@/components/home";
import { Splash } from "@/components/splash";
import { Landing } from "@/components/landing/landing";
import { routing } from "@/i18n/routing";
import { INSIDE_PI_APP_TEXT } from "@/lib/pi/sdk";

/**
 * Keeps the landing page from flashing up inside the Pi Sandbox. Pi Browser
 * itself never gets this page: see `proxy.ts`.
 */
const hideInPi = `${INSIDE_PI_APP_TEXT}&&document.documentElement.classList.add("in-pi")`;

export default function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = use(params);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: hideInPi }} />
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
