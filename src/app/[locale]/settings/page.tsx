import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SettingsView } from "@/components/settings-view";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/settings">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Settings" });
  return { title: t("title") };
}

export default async function Page({ params }: PageProps<"/[locale]/settings">) {
  await pageLocale(params);
  return <SettingsView />;
}
