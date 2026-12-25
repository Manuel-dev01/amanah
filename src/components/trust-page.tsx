import "server-only";
import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { CheckRecord } from "./check-record";
import { ProblemSign } from "./icons";
import { PayFromPage } from "./pay-from-page";
import { Face, People } from "./people";
import { RememberInvite } from "./remember-invite";
import { ProblemLine, RecordNotes, TrustSentence, Who } from "./record";
import { getPathname, Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getDb } from "@/lib/db";
import { listingsOf } from "@/lib/listings/service";
import { PI_NETWORK } from "@/lib/pi/network";
import { siteUrl } from "@/lib/site";
import { proofOf } from "@/lib/trust/anchor";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";

/** Null when nobody has that name. Only the name of someone who keeps their record private. */
export const loadTrust = cache(async (username: string) => {
  const db = await getDb();
  const user = await findUserByUsername(db, username);
  if (!user) return null;
  if (!user.recordPublicAt) return { hidden: true as const, username: user.username };
  const [trust, listings, proof] = await Promise.all([
    publicTrust(db, user),
    listingsOf(db, user.id),
    proofOf(db, user.id),
  ]);
  return { hidden: false as const, ...trust, listings, canCheck: proof !== null };
});

export async function trustMetadata(locale: Locale, username: string): Promise<Metadata> {
  const trust = await loadTrust(username);
  const t = await getTranslations({ locale, namespace: "Trust" });
  const common = await getTranslations({ locale, namespace: "Common" });
  if (!trust) return { title: t("notFound"), robots: { index: false } };
  const title = t("metaTitle", { name: trust.username });
  if (trust.hidden) return { title, robots: { index: false } };
  const image = `/api/card/${encodeURIComponent(trust.username)}?locale=${locale}`;
  return {
    title,
    description:
      t("people", { count: trust.independentCounterparties }) +
      (PI_NETWORK === "testnet" ? `. ${common("testVersion")}.` : ""),
    openGraph: { title, images: [{ url: image, width: 1080, height: 1080 }] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

const HEADLINE = "text-[clamp(2.5rem,7.4vw,5.5rem)] leading-[1.08] text-balance";
const SENTENCE = "max-w-[44em] text-[clamp(1.125rem,2vw,1.4375rem)] leading-[1.45] text-pretty";

/** Someone who hasn't chosen to show their record. Says where a buyer can see it. */
export async function PrivateRecord({ username }: { username: string }) {
  const t = await getTranslations("Trust");
  const signIn = await getTranslations("SignIn");
  return (
    <article className="page flex flex-1 flex-col gap-4 pt-2.5 pb-7">
      <RememberInvite username={username} />
      <Link href="/" className="display flex min-h-12 items-center self-start text-2xl">
        Amanah
      </Link>
      <Face name={username} className="size-20" />
      <h1 className="text-4xl leading-tight text-balance break-words">
        {t("privateTitle", { name: username })}
      </h1>
      <p className="max-w-[40em] text-lg text-pretty">{t("privateBody", { name: username })}</p>
      <footer className="mt-auto flex flex-col gap-2 text-sm">
        <p>
          <b>{t("sellingToo")}</b> {t("startYours")}
        </p>
        <p className="text-soft">{signIn("independent")}</p>
      </footer>
    </article>
  );
}

/** The public record, at /u/ and at a shop's own address. Always says the owner's Pi name. */
export async function TrustPage({ locale, username }: { locale: Locale; username: string }) {
  const trust = await loadTrust(username);
  if (!trust) notFound();
  if (trust.hidden) return <PrivateRecord username={trust.username} />;
  const t = await getTranslations("Trust");
  const signIn = await getTranslations("SignIn");
  const format = await getFormatter();
  const { username: name, independentCounterparties: people, latestProblem } = trust;
  const url = siteUrl() + getPathname({ locale, href: `/u/${name}` });
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "long" });
  const perRow = Math.min(24, Math.max(12, people));

  return (
    <article className="flex flex-1 flex-col gap-6.5 pb-7">
      <RememberInvite username={name} />
      <div className="page flex min-h-14 items-center pt-2.5">
        <Link href="/" className="display flex min-h-12 items-center text-2xl">
          Amanah
        </Link>
      </div>
      <div className="page flex flex-col gap-4">
        <header className="flex flex-wrap items-center gap-x-4">
          <Face name={name} className="size-20" />
          <div className="min-w-0 flex-1 basis-32">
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
        <RecordNotes trust={trust} className="max-w-[44em] text-base" />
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

      <PayFromPage username={name} canBePaid={trust.canBePaid} url={url} listings={trust.listings}>
        <section className="page flex flex-col gap-2.5">
          <h2 className="text-3xl">{t("explainTitle")}</h2>
          <p className="max-w-[40em] text-lg text-pretty">{t("explain", { name })}</p>
          {trust.canBePaid && <p className="max-w-[40em] text-lg font-bold">{t("payOnly")}</p>}
          <p className="text-soft text-sm">{t("since", { date: date(trust.memberSince) })}</p>
        </section>
        {trust.canCheck && (
          <CheckRecord
            name={name}
            now={{ people, trades: trust.settledTrades, problems: trust.problems }}
          />
        )}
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
