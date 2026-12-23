import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { VerifiedBadge } from "@/components/badges";
import { PaySellerButton } from "@/components/pay-seller-button";
import { ListingPhoto } from "@/components/listing-photo";
import { ShareCard } from "@/components/share-card";
import { TrustRing } from "@/components/trust-ring";
import { ProblemLine, TrustSentence } from "@/components/trust-sentence";
import { pageLocale } from "@/i18n/page";
import { getPathname } from "@/i18n/navigation";
import { getDb } from "@/lib/db";
import { listingsOf } from "@/lib/listings/service";
import { siteUrl } from "@/lib/site";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";

/** Public and works signed out, in any browser: this is the page PiNet shows. */
export const dynamic = "force-dynamic";

const loadTrust = cache(async (username: string) => {
  const db = await getDb();
  const user = await findUserByUsername(db, decodeURIComponent(username));
  if (!user) return null;
  const [trust, listings] = await Promise.all([publicTrust(db, user), listingsOf(db, user.id)]);
  return { ...trust, listings };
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
  const common = await getTranslations("Common");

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

      {trust.listings.length > 0 && (
        <section>
          <h2 className="text-xl font-extrabold tracking-tight">{t("forSale")}</h2>
          <ul className="mt-3 space-y-3">
            {trust.listings.map((item) => (
              <li key={item.id} className="bg-card space-y-3 rounded-xl p-4">
                <div className="flex gap-4">
                  <ListingPhoto item={item} alt="" />
                  <div className="min-w-0">
                    <h3 className="font-bold break-words">{item.title}</h3>
                    <p className="text-lg font-extrabold tabular-nums">
                      {common("pi", { amount: item.price })}
                    </p>
                  </div>
                </div>
                {item.description && <p className="break-words">{item.description}</p>}
                <PaySellerButton username={trust.username} listing={item.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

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
