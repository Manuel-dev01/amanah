import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccountSettings } from "@/components/account-settings";
import { LanguagePicker } from "@/components/language-picker";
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
  const t = await getTranslations("Settings");
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">{t("title")}</h1>
      <div className="space-y-8">
        <LanguagePicker />
        <AccountSettings />
      </div>
    </>
  );
}
