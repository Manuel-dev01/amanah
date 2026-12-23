import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PaySellerForm } from "@/components/pay-seller-form";
import { SignInGate } from "@/components/sign-in-gate";
import { TrustSummary } from "@/components/trust-summary";
import { pageLocale } from "@/i18n/page";
import { getDb } from "@/lib/db";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false } };

export default async function PaySellerPage({ params }: PageProps<"/[locale]/u/[username]/pay">) {
  await pageLocale(params);
  const db = await getDb();
  const user = await findUserByUsername(db, decodeURIComponent((await params).username));
  if (!user) notFound();
  const t = await getTranslations("Pay");
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold tracking-tight break-words">
        {t("payTitle", { name: user.username })}
      </h1>
      <section className="bg-card rounded-xl p-4">
        <TrustSummary trust={await publicTrust(db, user)} />
      </section>
      <SignInGate>
        <PaySellerForm seller={user.username} />
      </SignInGate>
    </div>
  );
}
