import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaySellerForm } from "@/components/pay-seller-form";
import { SignInGate } from "@/components/sign-in-gate";
import { PrivateRecord } from "@/components/trust-page";
import { pageLocale } from "@/i18n/page";
import { getDb } from "@/lib/db";
import { listingsOf } from "@/lib/listings/service";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false } };

export default async function PaySellerPage({
  params,
  searchParams,
}: PageProps<"/[locale]/u/[username]/pay">) {
  await pageLocale(params);
  const db = await getDb();
  const user = await findUserByUsername(db, decodeURIComponent((await params).username));
  if (!user) notFound();
  if (!user.recordPublicAt) return <PrivateRecord username={user.username} />;
  const wanted = (await searchParams).listing;
  const listing = (await listingsOf(db, user.id)).find((l) => l.id === wanted);
  return (
    <SignInGate>
      <PaySellerForm
        seller={await publicTrust(db, user)}
        preset={listing && { amount: listing.price, item: listing.title }}
      />
    </SignInGate>
  );
}
