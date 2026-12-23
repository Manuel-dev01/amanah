import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Settings } from "lucide-react";
import { DevBar } from "@/components/dev-bar";
import { Logo } from "@/components/logo";
import { Nav } from "@/components/nav";
import { PiBoot } from "@/components/pi-boot";
import { OfflineBar } from "@/components/states";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { siteUrl } from "@/lib/site";
import "../globals.css";

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "600", "800"],
  display: "swap",
  // Text shows at once in the system font. Preloading six files would compete
  // with the page itself on a slow connection.
  preload: false,
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Meta" });
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: t("title"), template: "%s · Amanah" },
    description: t("description"),
    applicationName: "Amanah",
  };
}

export const viewport: Viewport = {
  themeColor: "#f3f7f5",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations();

  return (
    <html lang={locale} className={beVietnam.variable}>
      <body className="min-h-dvh pb-[calc(5rem+env(safe-area-inset-bottom))]">
        <NextIntlClientProvider>
          <a
            href="#main"
            className="bg-primary text-primary-foreground sr-only rounded-md px-4 py-3 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-20"
          >
            {t("Nav.skip")}
          </a>
          <OfflineBar />
          <header className="mx-auto flex max-w-xl items-center justify-between px-4 pt-3">
            <Link href="/" className="text-primary flex min-h-12 items-center gap-2">
              <Logo className="size-8" />
              <span className="text-xl font-extrabold tracking-tight">Amanah</span>
            </Link>
            <Link
              href="/settings"
              aria-label={t("Nav.settings")}
              className="text-muted-foreground hover:bg-muted grid size-12 place-items-center rounded-lg"
            >
              <Settings className="size-6" aria-hidden />
            </Link>
          </header>
          <main id="main" className="mx-auto max-w-xl px-4 pt-4 pb-10">
            {children}
          </main>
          <footer className="text-muted-foreground mx-auto max-w-xl px-4 pb-6 text-sm">
            <ul className="flex flex-wrap gap-x-5">
              {(["privacy", "terms", "developers"] as const).map((page) => (
                <li key={page}>
                  <Link
                    href={`/${page}`}
                    className="inline-flex min-h-12 items-center underline underline-offset-4"
                  >
                    {t(`Common.${page}`)}
                  </Link>
                </li>
              ))}
            </ul>
            <DevBar />
          </footer>
          <Nav />
          <PiBoot />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
