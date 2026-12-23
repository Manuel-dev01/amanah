import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ReceiveFlow } from "@/components/receive-flow";
import { SignInGate } from "@/components/sign-in-gate";
import { pageLocale } from "@/i18n/page";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/receive">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Receive" });
  return { title: t("title") };
}

export default async function Page({ params }: PageProps<"/[locale]/receive">) {
  await pageLocale(params);
  const t = await getTranslations("Receive");
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">{t("title")}</h1>
      <SignInGate>
        <ReceiveFlow />
      </SignInGate>
    </>
  );
}
