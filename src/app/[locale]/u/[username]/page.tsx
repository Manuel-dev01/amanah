import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { VerifiedBadge } from "@/components/badges";
import { PaySellerButton } from "@/components/pay-seller-button";
import { ShareCard } from "@/components/share-card";
import { TrustRing } from "@/components/trust-ring";
import { ProblemLine, TrustSentence } from "@/components/trust-sentence";
import { pageLocale } from "@/i18n/page";
import { getPathname } from "@/i18n/navigation";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/site";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";

/** Public and works signed out, in any browser: this is the page PiNet shows. */
export const dynamic = "force-dynamic";

const loadTrust = cache(async (username: string) => {
  const db = await getDb();
  const user = await findUserByUsername(db, decodeURIComponent(username));
  return user ? publicTrust(db, user) : null;
});

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/u/[username]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const trust = await loadTrust((await params).username);
  const t = await getTranslations({ locale, namespace: "Trust" });
  if (!trust) return { title: t("notFound"), robots: { index: false } };
  const title = t("metaTitle", { name: trust.username });
  const image = `/api/card/${encodeURIComponent(trust.username)}?locale=${locale}`;
  return {
    title,
    description: t("people", { count: trust.independentCounterparties }),
    openGraph: { title, images: [{ url: image, width: 1080, height: 1080 }] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

export default async function TrustPage({ params }: PageProps<"/[locale]/u/[username]">) {
  const locale = await pageLocale(params);
  const trust = await loadTrust((await params).username);
  const t = await getTranslations("Trust");
  if (!trust) notFound();

  const format = await getFormatter();
  const people = trust.independentCounterparties;
  const url = siteUrl() + getPathname({ locale, href: `/u/${trust.username}` });
  const figures = [
    { label: t("trades"), value: trust.settledTrades },
    ...(trust.cities > 0 ? [{ label: t("cities"), value: trust.cities }] : []),
    { label: t("days"), value: trust.daysActive },
  ];

  return (
    <article className="space-y-8">
      <header className="text-center">
        <TrustRing
          username={trust.username}
          people={people}
          label={t("ringLabel", { count: people })}
          className="mx-auto w-full max-w-72"
        />
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight break-words">
          {trust.username}
        </h1>
        <div className="mt-1">
          <VerifiedBadge verified={trust.verified} />
        </div>
        <p className="mt-4 text-2xl font-bold">{t("people", { count: people })}</p>
      </header>

      <section className="bg-card space-y-3 rounded-xl p-5">
        <p className="text-lg">
          <TrustSentence trust={trust} />
        </p>
        {trust.settledTrades > 0 && (
          <>
            <ProblemLine problems={trust.problems} />
            <dl className="flex gap-8 border-t pt-3">
              {figures.map(({ label, value }) => (
                <div key={label} className="flex flex-col-reverse">
                  <dt className="text-muted-foreground text-sm">{label}</dt>
                  <dd className="text-2xl font-extrabold tabular-nums">{format.number(value)}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </section>

      <PaySellerButton username={trust.username} />
      <ShareCard username={trust.username} url={url} />

      <section>
        <h2 className="text-xl font-extrabold tracking-tight">{t("explainTitle")}</h2>
        <p className="mt-2">{t("explain")}</p>
        <p className="text-muted-foreground mt-2 text-sm">
          {t("since", {
            date: format.dateTime(new Date(trust.memberSince), { dateStyle: "long" }),
          })}
        </p>
      </section>
    </article>
  );
}
