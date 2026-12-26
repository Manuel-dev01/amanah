import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { InviteView } from "@/components/invite";
import { SignInGate } from "@/components/sign-in-gate";
import { pageLocale } from "@/i18n/page";
import { paymentsOpen } from "@/lib/payments/service";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/invite">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Invite" });
  return { title: t("title") };
}

export default async function Page({ params }: PageProps<"/[locale]/invite">) {
  await pageLocale(params);
  return (
    <SignInGate>
      <InviteView rewards={paymentsOpen()} />
    </SignInGate>
  );
}
