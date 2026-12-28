import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TrustPage } from "@/components/trust-page";
import { pageLocale } from "@/i18n/page";
import { getDb } from "@/lib/db";
import { trustPreview } from "@/lib/link-previews";
import { usernameAt } from "@/lib/shops/service";

/** A shop's own address. Shows the same record as /u/ and its Pi name. */
export const dynamic = "force-dynamic";

const owner = cache(async (address: string) => {
  const username = await usernameAt(await getDb(), decodeURIComponent(address));
  if (!username) notFound();
  return username;
});

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/s/[address]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const username = await owner((await params).address);
  return {
    ...(await trustPreview(locale, username)),
    alternates: { canonical: `/u/${encodeURIComponent(username)}` },
  };
}

export default async function ShopPage({ params }: PageProps<"/[locale]/s/[address]">) {
  const locale = await pageLocale(params);
  return <TrustPage locale={locale} username={await owner((await params).address)} />;
}
