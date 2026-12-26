import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { JoinButton } from "@/components/join";
import { Face, People } from "@/components/people";
import { RememberInvite } from "@/components/remember-invite";
import { ProblemLine, Who } from "@/components/record";
import { loadTrust } from "@/components/trust-page";
import { getPathname, Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page";
import { INVITE_DAYS } from "@/lib/invites/terms";
import { paymentsOpen } from "@/lib/payments/service";
import { siteUrl } from "@/lib/site";

/** Where an invite link leads. Works signed out, in any browser. */
export const dynamic = "force-dynamic";

type Props = PageProps<"/[locale]/join/[username]">;
const nameIn = async (params: Props["params"]) => decodeURIComponent((await params).username);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Invite" });
  const trust = await loadTrust(await nameIn(params));
  if (!trust) return { robots: { index: false } };
  const title = t("joinTitle", { name: trust.username });
  const about = { title, description: t("joinBody"), robots: { index: false } };
  if (trust.hidden) return about;
  const image = `/api/card/${encodeURIComponent(trust.username)}?locale=${locale}`;
  return {
    ...about,
    openGraph: { title, images: [{ url: image, width: 1080, height: 1080 }] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

export default async function JoinPage({ params }: Props) {
  const locale = await pageLocale(params);
  const trust = await loadTrust(await nameIn(params));
  if (!trust) notFound();
  const [t, start, record, signIn] = await Promise.all([
    getTranslations("Invite"),
    getTranslations("Start"),
    getTranslations("Trust"),
    getTranslations("SignIn"),
  ]);
  const name = trust.username;
  const url = siteUrl() + getPathname({ locale, href: `/join/${encodeURIComponent(name)}` });
  return (
    <article className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pt-2.5 pb-7">
      <RememberInvite username={name} explicit />
      <Link href="/" className="display flex min-h-12 items-center self-start text-2xl">
        Amanah
      </Link>
      <div className="flex flex-wrap items-center gap-x-3">
        <Face name={name} className="size-14" />
        <div className="min-w-0 flex-1 basis-32">
          <p className="display text-2xl break-words">{name}</p>
          {!trust.hidden && (
            <p className="text-sm break-words">
              <Who trust={trust} />
            </p>
          )}
        </div>
      </div>
      <h1 className="text-4xl leading-tight text-balance break-words">
        {t("joinTitle", { name })}
      </h1>
      <p className="text-lg text-pretty">{t("joinBody")}</p>
      {!trust.hidden && trust.settledTrades > 0 && (
        <section className="flex flex-col gap-2">
          <People count={trust.independentCounterparties} problems={trust.problems} />
          <p className="font-semibold">
            {record("people", { count: trust.independentCounterparties })}
          </p>
          <ProblemLine problems={trust.problems} plain />
        </section>
      )}
      <JoinButton url={url} />
      <ul className="border-b">
        {([1, 2, 3] as const).map((n) => (
          <li key={n} className="border-t py-3">
            <h2 className="font-sans text-base font-bold tracking-normal">{start(`title${n}`)}</h2>
            <p>{start(`body${n}`)}</p>
          </li>
        ))}
      </ul>
      {paymentsOpen() && <p className="font-semibold">{t("gift", { days: INVITE_DAYS, name })}</p>}
      <p className="text-soft text-sm">{signIn("independent")}</p>
    </article>
  );
}
