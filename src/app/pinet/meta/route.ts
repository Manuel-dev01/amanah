import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { handle } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { previewOf } from "@/lib/link-previews";
import { hostUrl } from "@/lib/site";

const decode = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

/**
 * PiNet asks here what a pinet.com link should show in a chat, once "Metadata
 * Support Type" is "backend" in the app's PiNet settings. The answer is Pi's
 * PiNetMetadataDTO: github.com/pi-apps/pi-platform-docs, pinet.md.
 */
export const GET = handle(async (request: Request) => {
  await enforceLimit(`pinet-meta:${clientIp(request)}`, 600, 60);
  const asked = new URL(request.url).searchParams.get("pathname") ?? "/";
  const parts = asked.split(/[?#]/)[0].split("/").filter(Boolean).map(decode);
  const locale = hasLocale(routing.locales, parts[0]) ? parts[0] : routing.defaultLocale;
  const path = hasLocale(routing.locales, parts[0]) ? parts.slice(1) : parts;
  const [t, preview] = await Promise.all([
    getTranslations({ locale, namespace: "Meta" }),
    previewOf(locale, path),
  ]);
  const title = preview.title ? `${preview.title} · Amanah` : t("title");
  const description = preview.description ?? t("description");
  const full = (url: string) => new URL(url, hostUrl()).href;
  const [image] = imagesOf(preview);
  return Response.json(
    {
      title,
      description,
      openGraph: {
        type: "website",
        title,
        description,
        images: [{ ...image, url: full(image.url), alt: title }],
      },
      twitter: { card: "summary_large_image", title, description, images: [full(image.url)] },
      icons: { icon: full("/icon.png"), apple: full("/apple-icon.png") },
    },
    { headers: { "cache-control": "public, max-age=60, s-maxage=60" } },
  );
});

type Picture = { url: string; width: number; height: number };
const imagesOf = ({ openGraph }: Metadata) => (openGraph?.images ?? []) as Picture[];
