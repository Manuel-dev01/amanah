import type { Metadata } from "next";
import { TrustPage } from "@/components/trust-page";
import { pageLocale } from "@/i18n/page";
import { trustPreview } from "@/lib/link-previews";

/** Public and works signed out, in any browser: this is the page PiNet shows. */
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/u/[username]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  return trustPreview(locale, decodeURIComponent((await params).username));
}

export default async function Page({ params }: PageProps<"/[locale]/u/[username]">) {
  const locale = await pageLocale(params);
  return <TrustPage locale={locale} username={decodeURIComponent((await params).username)} />;
}
