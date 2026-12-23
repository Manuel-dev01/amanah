import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { Home } from "@/components/home";
import { Landing } from "@/components/landing/landing";
import { routing } from "@/i18n/routing";
import { insidePiApp } from "@/lib/pi/sdk";

/** Keeps the landing page from flashing up inside Pi Browser. */
const hideInPi = `(${insidePiApp.toString()})()&&document.documentElement.classList.add("in-pi")`;

export default function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = use(params);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: hideInPi }} />
      <Home landing={<Landing />} />
    </>
  );
}
