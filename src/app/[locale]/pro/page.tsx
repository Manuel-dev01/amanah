import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ProView } from "@/components/pro";
import { SignInGate } from "@/components/sign-in-gate";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({ params }: PageProps<"/[locale]/pro">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Pro" });
  return { title: t("title") };
}

export default async function Page({ params }: PageProps<"/[locale]/pro">) {
  await pageLocale(params);
  return (
    <SignInGate>
      <ProView />
    </SignInGate>
  );
}
