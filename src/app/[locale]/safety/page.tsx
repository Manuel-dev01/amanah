import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { LineDrawing } from "@/components/lines";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page";
import { getDb } from "@/lib/db";
import { REPORT_DAYS, safetyReport, type SafetyReport } from "@/lib/shield/report";

/** Public, like the trust pages. Made fresh, and kept for a few minutes. */
export const dynamic = "force-dynamic";
const KEEP_MS = 10 * 60_000;
let kept: { at: number; report: Promise<SafetyReport> } | null = null;

function latest(): Promise<SafetyReport> {
  if (!kept || Date.now() - kept.at > KEEP_MS) {
    const report = getDb().then((db) => safetyReport(db));
    kept = { at: Date.now(), report };
    report.catch(() => (kept = null));
  }
  return kept.report;
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/safety">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "Safety" });
  return { title: t("title"), description: t("intro") };
}

export default async function SafetyPage({ params }: PageProps<"/[locale]/safety">) {
  await pageLocale(params);
  const [t, shield, format, report] = await Promise.all([
    getTranslations("Safety"),
    getTranslations("Shield"),
    getFormatter(),
    latest(),
  ]);
  const { checks, found, trades, problems } = report;
  const most = found?.tricks[0]?.count ?? 1;
  return (
    <article className="page flex flex-1 flex-col gap-7 pt-2.5 pb-7">
      <Link href="/" className="display flex min-h-12 items-center self-start text-2xl">
        Amanah
      </Link>
      <header className="flex flex-col gap-2.5">
        <h1 className="text-[clamp(2.25rem,6vw,4rem)] leading-[1.08] text-balance">{t("title")}</h1>
        <p className="text-soft">
          {format.dateTimeRange(report.from, report.to, { dateStyle: "long" })}
        </p>
        <p className="max-w-[40em] text-lg text-pretty">{t("intro")}</p>
      </header>

      <section className="flex flex-col gap-3">
        <LineDrawing shape={found && found.scams > 0 ? "tangled" : "flat"} className="w-31" />
        <h2 className="text-3xl">
          {found ? t("scams", { scams: found.scams, checks }) : t("tooFew")}
        </h2>
        <p className="max-w-[40em] text-lg">
          {found ? t("careful", { count: found.careful }) : t("tooFewBody", { count: checks })}
        </p>
      </section>

      {found && found.tricks.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-3xl">{t("tricksTitle")}</h2>
          <ol className="flex max-w-180 flex-col">
            {found.tricks.map(({ code, count }) => (
              <li key={code} className="flex flex-col gap-1.5 border-t py-3">
                <div className="flex items-baseline justify-between gap-3 font-bold">
                  <span className="min-w-0">{t(`tricks.${code}`)}</span>
                  <span className="display text-2xl">{format.number(count)}</span>
                </div>
                <span
                  aria-hidden
                  className="bg-problem block h-1.5 rounded-full"
                  style={{ width: `${Math.max(4, (100 * count) / most)}%` }}
                />
                <p>{shield(`rules.${code}`)}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-3xl">{t("tradesTitle")}</h2>
        <p className="text-lg">{t("trades", { trades, problems })}</p>
      </section>

      <div className="flex flex-wrap gap-2.5">
        <Link href="/shield" className={buttonVariants()}>
          {t("checkOne")}
        </Link>
      </div>
      <p className="text-soft max-w-[44em] text-sm">{t("how", { days: REPORT_DAYS })}</p>
    </article>
  );
}
