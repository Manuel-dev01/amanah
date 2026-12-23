import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ShieldForm } from "@/components/shield-form";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/shield">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Shield" });
  return { title: t("title") };
}

export default async function Page({ params }: PageProps<"/[locale]/shield">) {
  await pageLocale(params);
  return <ShieldForm />;
}
