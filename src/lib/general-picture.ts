import type { Locale } from "@/i18n/routing";

/** The tags that put a picture beside a link in a chat. */
export const picture = (url: string, width: number, height: number) => ({
  openGraph: { type: "website" as const, images: [{ url, width, height }] },
  twitter: { card: "summary_large_image" as const, images: [url] },
});

/** For every page without a picture of its own. */
export const generalPicture = (locale: Locale) =>
  picture(`/api/picture?locale=${locale}`, 1200, 630);
