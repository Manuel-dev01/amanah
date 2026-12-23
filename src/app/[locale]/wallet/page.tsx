import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { WalletView } from "@/components/connect-wallet";
import { SignInGate } from "@/components/sign-in-gate";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/wallet">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Wallet" });
  return { title: t("row") };
}

export default async function Page({ params }: PageProps<"/[locale]/wallet">) {
  await pageLocale(params);
  return (
    <SignInGate>
      <WalletView />
    </SignInGate>
  );
}
