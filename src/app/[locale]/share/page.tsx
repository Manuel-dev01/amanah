import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ShareRecord } from "@/components/share-record";
import { SignInGate } from "@/components/sign-in-gate";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/share">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Trust" });
  return { title: t("shareTitle") };
}

export default async function SharePage({ params }: PageProps<"/[locale]/share">) {
  await pageLocale(params);
  return (
    <SignInGate>
      <ShareRecord />
    </SignInGate>
  );
}
