import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { PiBoot } from "@/components/pi-boot";
import { TestStrip } from "@/components/test-strip";
import { routing } from "@/i18n/routing";
import { generalPicture } from "@/lib/general-picture";
import { hostUrl } from "@/lib/site";
import "../globals.css";

const onest = Onest({ variable: "--font-onest", subsets: ["latin"], display: "swap" });

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Meta" });
  return {
    metadataBase: new URL(hostUrl()),
    title: { default: t("title"), template: "%s · Amanah" },
    description: t("description"),
    applicationName: "Amanah",
    ...generalPicture(locale),
  };
}

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations();
  // Only the server uses these words, so phones needn't load them.
  const messages = {
    ...(await getMessages()),
    Landing: undefined,
    Meta: undefined,
    Notify: undefined,
  };

  return (
    // The home page marks <html> before React starts, so React must not object.
    <html
      lang={locale}
      className={onest.variable}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider messages={messages}>
          <a
            href="#main"
            className="bg-line sr-only rounded-md px-4 py-3 text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-20"
          >
            {t("Nav.skip")}
          </a>
          <main id="main" className="flex flex-1 flex-col">
            <TestStrip />
            {children}
          </main>
          <PiBoot />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
