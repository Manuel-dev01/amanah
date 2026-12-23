import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StartAgain } from "@/components/start-again";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/start">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Start" });
  return { title: t("title1") };
}

/** The first steps, for people who want to see them again. */
export default async function StartPage({ params }: PageProps<"/[locale]/start">) {
  await pageLocale(params);
  return <StartAgain />;
}
