import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ProblemSign } from "@/components/icons";
import { PayFromPage } from "@/components/pay-from-page";
import { Face, People } from "@/components/people";
import { ProblemLine, TrustSentence, Who } from "@/components/record";
import { getPathname, Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page";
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

const HEADLINE = "text-[clamp(2.5rem,7.4vw,5.5rem)] leading-[1.08] text-balance";
const SENTENCE = "max-w-[44em] text-[clamp(1.125rem,2vw,1.4375rem)] leading-[1.45] text-pretty";

export default async function TrustPage({ params }: PageProps<"/[locale]/u/[username]">) {
  const locale = await pageLocale(params);
  const trust = await loadTrust((await params).username);
  if (!trust) notFound();
  const t = await getTranslations("Trust");
  const signIn = await getTranslations("SignIn");
  const format = await getFormatter();
  const { username: name, independentCounterparties: people, latestProblem } = trust;
  const url = siteUrl() + getPathname({ locale, href: `/u/${name}` });
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "long" });
  const perRow = Math.min(24, Math.max(12, people));

  return (
    <article className="flex flex-1 flex-col gap-6.5 pb-7">
      <div className="page flex min-h-14 items-center pt-2.5">
        <Link href="/" className="display flex min-h-12 items-center text-2xl">
          Amanah
        </Link>
      </div>
      <div className="page flex flex-col gap-4">
        <header className="flex items-center gap-4">
          <Face name={name} className="size-20" />
          <div className="min-w-0">
            {/* Shrinks a long username before it has to break in the middle. */}
            <h1
              className="text-4xl leading-tight break-words"
              style={{
                fontSize: `clamp(1.25rem, calc((100vw - 8.5rem) / ${(name.length * 0.62).toFixed(2)}), 2.125rem)`,
              }}
            >
              {name}
            </h1>
            <p className="text-lg break-words">
              <Who trust={trust} />
            </p>
          </div>
        </header>
        {trust.settledTrades === 0 ? (
          <>
            <People count={0} />
            <h2 className={HEADLINE}>{t("newTitle")}</h2>
            <p className={SENTENCE}>{t("newBody")}</p>
          </>
        ) : (
          <>
            <h2 className={HEADLINE}>{t("people", { count: people })}</h2>
            <People count={people} problems={trust.problems} className="md:hidden" />
            <People
              count={people}
              problems={trust.problems}
              perRow={perRow}
              width={perRow * 41}
              className="hidden md:block"
            />
            <p className={SENTENCE}>
              <TrustSentence trust={trust} />
            </p>
            {trust.problems === 0 && <ProblemLine problems={0} />}
          </>
        )}
        {trust.problems > 0 && (
          <div className="border-problem flex max-w-180 items-start gap-3.5 rounded-xl border-3 px-4 py-3.5">
            <ProblemSign className="size-7.5" />
            <div className="min-w-0">
              <p className="text-problem text-xl font-bold">
                {t("problems", { count: trust.problems })}
              </p>
              {latestProblem && (
                <p>
                  {trust.problems > 1 && `${t("newest")} `}
                  {`${date(latestProblem.at)}. ${t(`reason.${latestProblem.reason ?? "none"}`)}. ${t(`state.${latestProblem.state}`)}.`}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <PayFromPage username={name} url={url} listings={trust.listings}>
        <section className="page flex flex-col gap-2.5">
          <h2 className="text-3xl">{t("explainTitle")}</h2>
          <p className="max-w-[40em] text-lg text-pretty">{t("explain", { name })}</p>
          <p className="max-w-[40em] text-lg font-bold">{t("payOnly")}</p>
          <p className="text-soft text-sm">{t("since", { date: date(trust.memberSince) })}</p>
        </section>
      </PayFromPage>

      <footer className="page mt-auto flex flex-col gap-2 text-sm">
        <svg viewBox="0 0 1120 24" aria-hidden className="block w-full">
          <path
            d="M2 12c90-14 180 14 280 0s180 12 280 0 190-12 280 0 180 10 276 0"
            fill="none"
            stroke="var(--color-line)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
        <p>
          <b>{t("sellingToo")}</b> {t("startYours")}
        </p>
        <p className="text-soft">{signIn("independent")}</p>
      </footer>
    </article>
  );
}
