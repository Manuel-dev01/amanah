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
  const t = await getTranslations("Scan");
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">{t("title")}</h1>
      <ScanFlow />
    </>
  );
}
