import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { Link } from "@/i18n/navigation";
import { LANGUAGES } from "@/i18n/languages";
import { routing } from "@/i18n/routing";
import { siteUrl } from "@/lib/site";
import { DevBar } from "../dev-bar";
import { LanguageLink } from "../language-link";
import { ExampleLinks } from "../examples/frame";
import { People } from "../people";
import { buttonVariants } from "../ui/button";
import { LandingHeader } from "./header";
import { OpenButton, OpenInPi } from "./open-in-pi";
import { Phones } from "./phones";
import { SCRIBBLE } from "./scribble";
import { StoryStage } from "./story-stage";

const HEADING = "text-[clamp(2.375rem,6vw,5.5rem)] leading-[1.08]";
const TEXT = "text-[clamp(1.125rem,min(1.75vw,2.9vh),1.4375rem)] leading-[1.45] text-pretty";
const BIG_BUTTON = "min-h-15 px-7.5 text-xl";

/** What people see in an ordinary browser. Written entirely by the server. */
export function Landing() {
  const t = useTranslations("Landing");
  const nav = useTranslations("Nav");
  const trust = useTranslations("Trust");
  return (
    <div className="landing">
      <OpenInPi
        url={siteUrl()}
        words={{
          title: t("typeAddress"),
          scan: trust("scanPi"),
          address: t("address"),
          close: t("close"),
        }}
      >
        <LandingHeader
          links={[
            { href: "#trust", label: t("earned") },
            { href: "#shield", label: nav("shield") },
            { href: "#sellers", label: t("forSellers") },
            { href: "#developers", label: t("forDevelopers") },
          ]}
          words={{ nav: t("nav"), menu: t("menu"), open: t("open") }}
        />
        <Story />
        <Earned />
        <Shield />
        <section id="sellers" className="scroll-mt-12 py-20">
          <div className="wide-page">
            <h2 className={cn(HEADING, "max-w-[11em]")}>{t("prove")}</h2>
            <p className={cn(TEXT, "mt-3.5 max-w-[34em]")}>{t("proveBody")}</p>
          </div>
          <Phones />
        </section>
        <section id="developers" className="bg-line scroll-mt-12 py-19 text-white">
          <div className="wide-page">
            <h2 className={cn(HEADING, "max-w-[12em]")}>{t("building")}</h2>
            <p className={cn(TEXT, "mt-3.5 max-w-[34em]")}>{t("buildingBody")}</p>
            <Link
              href="/developers"
              className={cn(
                TEXT,
                "mt-3 inline-flex min-h-12 items-center font-bold underline underline-offset-4 focus-visible:outline-white",
              )}
            >
              {t("guide")}
            </Link>
          </div>
        </section>
        <section className="pt-21">
          <div className="wide-page">
            <h2 className={cn(HEADING, "max-w-[12em]")}>{t("checkOne")}</h2>
            <div className="mt-6.5 flex flex-wrap items-center gap-x-6.5 gap-y-3.5">
              <OpenButton className={BIG_BUTTON}>{t("open")}</OpenButton>
              <p className={TEXT}>{t("free")}</p>
            </div>
          </div>
          <div aria-hidden className="mt-10">
            <People count={6} perRow={6} width={360} className="md:hidden" />
            <People count={16} perRow={16} width={1280} className="hidden md:block" />
          </div>
          <Footer />
        </section>
      </OpenInPi>
    </div>
  );
}

function Caption({
  stage,
  className,
  children,
}: {
  stage: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-caption
      // The drawing takes over from here once it has loaded.
      style={{ transform: `translateX(${stage * 100}%)` }}
      className={cn(
        "absolute inset-0 flex flex-col items-start px-[calc(max(0px,(100%-90rem)/2)+clamp(1.25rem,5vw,4rem))] pt-[clamp(4.875rem,11vh,6.5rem)] pb-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Story() {
  const t = useTranslations("Landing");
  const trust = useTranslations("Trust");
  const examples = useTranslations("Examples");
  return (
    <StoryStage picture={t("picture")}>
      <noscript>
        <style>{`.story,.story>div{height:auto!important;position:static!important}.story canvas{display:none!important}.story [data-caption]{position:static!important;transform:none!important}`}</style>
      </noscript>
      <Caption stage={0}>
        <h1 className="max-w-[13em] text-[clamp(2.375rem,min(6.2vw,10.4vh),5.625rem)] leading-[1.08]">
          {t("stranger")}
        </h1>
        <p className={cn(TEXT, "mt-4 max-w-[24em] font-medium")}>{t("strangerBody")}</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-1">
          <Link href="/examples/try" className={buttonVariants({ className: "min-h-13 px-6" })}>
            {examples("try.title")}
          </Link>
          <Link
            href="/examples/circle"
            className="flex min-h-12 items-center font-bold underline underline-offset-4"
          >
            {t("seeFakes")}
          </Link>
        </div>
      </Caption>
      <Caption stage={1}>
        <h2 className="max-w-[9em] text-[clamp(2.25rem,min(5.4vw,9.1vh),4.875rem)] leading-[1.08]">
          {t("photo")}
        </h2>
        <p className={cn(TEXT, "mt-3.5 max-w-[20em]")}>{t("photoBody")}</p>
      </Caption>
      <Caption stage={2}>
        <h2 className="text-[clamp(2.125rem,min(4.6vw,7.7vh),4.125rem)] leading-[1.08]">
          {t("people")}
        </h2>
        <p className={cn(TEXT, "mt-2.5 max-w-[44em]")}>{t("peopleBody")}</p>
      </Caption>
      <Caption stage={3} className="items-center text-center">
        <h2 className="text-[clamp(2.25rem,min(5vw,8.4vh),4.5rem)] leading-[1.08]">
          {t("circles")}
        </h2>
        <p className={cn(TEXT, "mt-2.5 max-w-[34em] text-balance")}>{t("circlesBody")}</p>
      </Caption>
      <Caption stage={4}>
        <h2 className="max-w-[7em] text-[clamp(2.25rem,min(5.4vw,9.1vh),4.875rem)] leading-[1.08]">
          {t("drawnToo")}
        </h2>
        <p className={cn(TEXT, "mt-3.5 max-w-[20em]")}>
          <b className="text-problem">{trust("problems", { count: 1 })}.</b> {t("drawnTooBody")}
        </p>
      </Caption>
      <Caption stage={5} className="items-end text-right">
        <h2 className="max-w-[9em] text-[clamp(2.25rem,min(5.8vw,9.7vh),5.25rem)] leading-[1.08]">
          {t("know")}
        </h2>
        <div className="mt-8 flex flex-col items-end gap-6">
          <OpenButton className={BIG_BUTTON}>{t("open")}</OpenButton>
          <p className={TEXT}>{t("free")}</p>
        </div>
        <p data-note className="mt-auto max-w-[44em] text-sm text-pretty">
          {t("note")}
        </p>
      </Caption>
    </StoryStage>
  );
}

/** Three loops that never quite meet, round someone 156 units tall. */
const ROUNDS = Array.from({ length: 109 }, (_, i) => {
  const angle = (i / 36) * Math.PI * 2;
  const size = 1 - i / 900;
  const x = 210 + Math.cos(angle) * 90 * size;
  const y = 85 - Math.sin(angle) * 70 * size;
  return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
}).join("");

function Earned() {
  const t = useTranslations("Landing");
  const examples = useTranslations("Examples");
  const pen = { fill: "none", stroke: "var(--color-line)", strokeWidth: 5 } as const;
  return (
    <section id="trust" className="scroll-mt-12 pt-22 pb-15">
      <div className="wide-page">
        <h2 className={cn(HEADING, "max-w-[11em]")}>{t("earned")}</h2>
        <ul className="mt-5">
          <Way title={t("more")} what={t("moreWhat")} body={t("moreBody")}>
            <People count={4} perRow={4} width={420} label={t("moreAlt")} />
          </Way>
          <Way flip title={t("same")} what={t("sameWhat")} body={t("sameBody")}>
            <People count={1} perRow={1} width={420} maxRadius={34} label={t("sameAlt")}>
              <path d={ROUNDS} strokeLinecap="round" {...pen} />
            </People>
          </Way>
          <Way title={t("none")} what={t("noneWhat")} body={t("noneBody")}>
            <People count={3} perRow={3} width={420} maxRadius={26} label={t("noneAlt")}>
              <path
                d="M62 79.6C62 -70.4 360 -70.4 360 79.6"
                strokeDasharray="2 14"
                strokeLinecap="round"
                {...pen}
              />
            </People>
          </Way>
          <Way flip problem title={t("mark")} what={t("markWhat")} body={t("markBody")}>
            <People count={4} perRow={5} width={420} problems={1} label={t("markAlt")} />
          </Way>
        </ul>
        <div className="mt-14">
          <h3 className="display text-[clamp(1.875rem,4vw,3.125rem)] leading-[1.12]">
            {examples("title")}
          </h3>
          <p className={cn(TEXT, "mt-1.5 mb-4 max-w-[34em]")}>{examples("intro")}</p>
          <ExampleLinks />
        </div>
      </div>
    </section>
  );
}

/** One row. Its people stand on the row's own line. */
function Way({
  title,
  what,
  body,
  flip = false,
  problem = false,
  children,
}: {
  title: string;
  what: string;
  body: string;
  flip?: boolean;
  problem?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className={cn(
        "border-line flex flex-wrap items-end justify-between gap-x-10 gap-y-1.5 border-b-6 pt-8.5",
        flip && "flex-row-reverse",
      )}
    >
      <div className="max-w-140 flex-[1_1_18rem] pb-6.5">
        <h3
          className={cn(
            "display text-[clamp(1.875rem,4vw,3.125rem)] leading-[1.12]",
            problem && "text-problem",
          )}
        >
          {title}
        </h3>
        <p className={cn(TEXT, "mt-1.5")}>
          <b>{what}</b> {body}
        </p>
      </div>
      <div className="-mb-1.5 min-w-[min(100%,16.25rem)] flex-[0_1_26rem]">{children}</div>
    </li>
  );
}

function Shield() {
  const t = useTranslations("Landing");
  const shield = useTranslations("Shield");
  return (
    <section id="shield" className="bg-wash scroll-mt-12 overflow-hidden pt-21 pb-22">
      <div className="wide-page">
        <h2 className={cn(HEADING, "max-w-[12em]")}>{t("wrong")}</h2>
        <div className="relative mt-8.5 max-w-225">
          <blockquote className="border-line rounded-[1.75rem] rounded-bl-md border-4 bg-white p-[clamp(1.25rem,3vw,2.25rem)] text-[clamp(1.3125rem,2.9vw,2.25rem)] leading-[1.38] font-medium">
            {shield("example")}
          </blockquote>
          <svg
            aria-hidden
            viewBox="0 0 900 260"
            className="pointer-events-none absolute top-[calc(100%-0.5rem)] left-[4%] block h-auto w-[92%] overflow-visible md:top-[70%]"
          >
            <path
              className="line-grow"
              pathLength={1}
              d={SCRIBBLE}
              fill="none"
              stroke="var(--color-problem)"
              strokeWidth="6"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="mt-[clamp(6rem,17vw,11.875rem)] flex flex-wrap items-start gap-x-14 gap-y-5">
          <p className="display text-problem text-[clamp(2.125rem,4.6vw,3.75rem)] leading-[1.08]">
            {shield("likely_scam")}
          </p>
          <div className="max-w-[36rem] flex-[1_1_20rem]">
            <p className={TEXT}>
              {t("wrongBody")} <b>{t("wrongLimit")}</b> {t("wrongPromise")}
            </p>
            <Link href="/shield" className={buttonVariants({ className: "mt-5" })}>
              {t("tryIt")}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const t = useTranslations("Landing");
  const common = useTranslations("Common");
  const safety = useTranslations("Safety");
  const current = useLocale();
  const link = "flex min-h-12 min-w-12 items-center underline underline-offset-4";
  return (
    <footer className="wide-page pt-6 pb-10 text-sm">
      <p className="max-w-[46em]">{t("footer")}</p>
      <div className="mt-3 flex flex-wrap justify-between gap-x-12">
        <nav aria-label={t("languages")} className="flex flex-wrap gap-x-6">
          {routing.locales.map((locale) => (
            <LanguageLink
              key={locale}
              locale={locale}
              aria-current={locale === current ? "true" : undefined}
              className={cn(link, locale === current && "font-bold no-underline")}
            >
              {LANGUAGES[locale]}
            </LanguageLink>
          ))}
        </nav>
        <div className="flex flex-wrap gap-x-6">
          <Link href="/safety" className={link}>
            {safety("link")}
          </Link>
          <Link href="/privacy" className={link}>
            {common("privacy")}
          </Link>
          <Link href="/terms" className={link}>
            {common("terms")}
          </Link>
        </div>
      </div>
      <DevBar />
    </footer>
  );
}
