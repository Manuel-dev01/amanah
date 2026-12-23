import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ScanFlow } from "@/components/scan-flow";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({ params }: PageProps<"/[locale]/scan">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Scan" });
  return { title: t("title") };
}

export default async function Page({ params }: PageProps<"/[locale]/scan">) {
  await pageLocale(params);
  return <ScanFlow />;
}
