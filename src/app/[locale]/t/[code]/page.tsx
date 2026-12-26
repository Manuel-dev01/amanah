import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SignInGate } from "@/components/sign-in-gate";
import { TradeView } from "@/components/trade-view";
import { pageLocale } from "@/i18n/page";

/** The short link a seller sends: "Did it arrive?" for one trade. */
export async function generateMetadata({
  params,
}: PageProps<"/[locale]/t/[code]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Trade" });
  return { title: t("arrivedTitle"), robots: { index: false } };
}

export default async function TradeLinkPage({ params }: PageProps<"/[locale]/t/[code]">) {
  await pageLocale(params);
  const { code } = await params;
  return (
    <SignInGate>
      <TradeView id={code} />
    </SignInGate>
  );
}
