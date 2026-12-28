import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PayFlow } from "@/components/pay-flow";
import { RememberInvite } from "@/components/remember-invite";
import { pageLocale } from "@/i18n/page";
import { getDb } from "@/lib/db";
import { isIntentId } from "@/lib/intents/codes";
import { getIntent } from "@/lib/intents/service";
import { requestPreview } from "@/lib/link-previews";
import { viewIntent } from "@/lib/intents/view";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/i/[id]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  return requestPreview(locale, (await params).id);
}

export default async function IntentPage({ params }: PageProps<"/[locale]/i/[id]">) {
  await pageLocale(params);
  await connection();
  const { id } = await params;
  const db = await getDb();
  const intent = isIntentId(id) ? await getIntent(db, id) : null;
  if (!intent) notFound();
  const view = await viewIntent(db, intent);
  return (
    <>
      <RememberInvite username={view.seller.username} />
      <PayFlow initial={view} />
    </>
  );
}
