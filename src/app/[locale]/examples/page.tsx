import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ExampleLinks, ExamplePage } from "@/components/examples/frame";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/examples">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Examples" });
  return { title: t("title"), description: t("intro"), robots: { index: false } };
}

export default async function ExamplesPage({ params }: PageProps<"/[locale]/examples">) {
  await pageLocale(params);
  const t = await getTranslations("Examples");
  return (
    <ExamplePage title={t("title")} intro={t("intro")}>
      <ExampleLinks />
    </ExamplePage>
  );
}
