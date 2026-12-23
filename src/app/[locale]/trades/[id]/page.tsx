import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SignInGate } from "@/components/sign-in-gate";
import { TradeView } from "@/components/trade-view";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/trades/[id]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Trade" });
  return { title: t("title"), robots: { index: false } };
}

export default async function TradePage({ params }: PageProps<"/[locale]/trades/[id]">) {
  await pageLocale(params);
  const { id } = await params;
  return (
    <SignInGate>
      <TradeView id={id} />
    </SignInGate>
  );
}
