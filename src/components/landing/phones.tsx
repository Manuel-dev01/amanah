import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { siteUrl } from "@/lib/site";
import { Icon } from "../icons";
import { DrawnTick, ProgressLine } from "../lines";
import { Face, People } from "../people";
import { QrCode } from "../qr-code";
import { buttonVariants } from "../ui/button";

/** Three pictures of the app, made of its own parts so they can't go stale. */
export function Phones() {
  const t = useTranslations("Landing");
  return (
    <div
      tabIndex={0}
      role="group"
      aria-label={t("steps")}
      className="mt-7.5 overflow-x-auto outline-offset-[-3px]"
    >
      <ol className="mx-auto flex w-max gap-[clamp(1.75rem,7vw,6rem)] px-[clamp(1.25rem,5vw,4rem)] pb-3">
        <Step title={`1. ${t("paid")}`} body={t("paidBody")}>
          <AskScreen />
        </Step>
        <Step title={`2. ${t("joins")}`} body={t("joinsBody")}>
          <ArrivedScreen />
        </Step>
        <Step title={`3. ${t("card")}`} body={t("cardBody")}>
          <CardScreen />
        </Step>
      </ol>
    </div>
  );
}

function Step({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <li className="flex w-72 flex-col gap-3.5">
      <div className="min-h-25">
        <h3 className="display text-[1.75rem] leading-tight">{title}</h3>
        <p className="mt-1 text-lg">{body}</p>
      </div>
      <div
        aria-hidden
        inert
        className="border-ink h-160 w-72 overflow-hidden rounded-[1.875rem] border-5 bg-white"
      >
        <div className="flex h-[49.2rem] w-87 origin-top-left scale-80 flex-col">{children}</div>
      </div>
    </li>
  );
}

function Bar({ title }: { title: string }) {
  return (
    <p className="flex min-h-13 items-center gap-3 px-3.5 pt-1 font-bold">
      <Icon name="back" />
      {title}
    </p>
  );
}

function AskScreen() {
  const t = useTranslations("Receive");
  const landing = useTranslations("Landing");
  return (
    <>
      <Bar title={t("show")} />
      <div className="flex flex-1 flex-col gap-4 px-4 pt-2">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="display text-4xl">14.5 Pi</span>
          <span className="text-sm">{landing("fabric")}</span>
        </p>
        {/* Anyone who scans the picture ends up at the real thing. */}
        <QrCode value={siteUrl()} label="" />
        <p className="text-center text-sm">
          {t("orType")}
          <span className="display block text-4xl">AMN-7Q3K9F</span>
        </p>
        <div className="flex flex-col gap-1">
          <ProgressLine at={0.1} />
          <p className="text-lg font-bold">{t("waiting")}</p>
        </div>
        <p className="text-sm">{t("handOver")}</p>
      </div>
      <div className="px-4 py-3.5">
        <span className={buttonVariants({ variant: "outline", className: "w-full" })}>
          {t("sendLink")}
        </span>
      </div>
    </>
  );
}

function ArrivedScreen() {
  const t = useTranslations("Receive");
  const words = useTranslations("Trade");
  const landing = useTranslations("Landing");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  return (
    <>
      <div className="bg-line px-4 pt-6 pb-5 text-white">
        <p className="flex items-center gap-3.5">
          <DrawnTick />
          <span className="display text-5xl">{words("arrived")}</span>
        </p>
        <p className="mt-2 text-xl font-semibold">{landing("fabric")}, 14.5 Pi</p>
      </div>
      <div className="flex flex-1 flex-col gap-3 px-4 pt-4">
        <People count={24} />
        <p className="display text-3xl">{trust("people", { count: 24 })}</p>
        <p className="text-lg">
          {landing("says", { name: "Tunde" })} {t("inWallet")}
        </p>
      </div>
      <div className="flex flex-col gap-2 px-4 py-3.5">
        <span className={buttonVariants()}>{t("shareRecord")}</span>
        <span className={buttonVariants({ variant: "link", size: "sm" })}>{common("done")}</span>
      </div>
    </>
  );
}

function CardScreen() {
  const t = useTranslations("Trust");
  const common = useTranslations("Common");
  const format = useFormatter();
  return (
    <>
      <Bar title={t("shareTitle")} />
      <div className="flex flex-1 flex-col gap-4 px-4 pt-2">
        <div className="border-line flex flex-col gap-1.5 rounded-2xl border-3 p-3.5">
          <div className="flex items-center gap-2.5">
            <Face name="Amina" className="size-11" />
            <p className="text-xs">
              <span className="display block text-xl">Amina</span>
              {common("cityLine", { status: common("walletLinked"), city: "Lagos" })}
            </p>
          </div>
          <p className="display text-2xl">{t("people", { count: 23 })}</p>
          <People count={23} problems={1} />
          <p className="text-problem flex items-center gap-2 text-xs font-bold">
            <Icon name="warning" className="size-5" />
            {t("problems", { count: 1 })}
          </p>
          <p className="border-line border-t-2 pt-2 text-xs">
            <b className="block">{t("liveRecord")}</b>
            {t("asOf", { date: format.dateTime(new Date(), { dateStyle: "long" }) })}
          </p>
        </div>
        <p className="bg-wash rounded-xl px-3.5 py-3 text-sm">
          <b>{t("cardHonest")}</b> {t("cardHonestBody")}
        </p>
      </div>
      <div className="flex flex-col gap-2 px-4 py-3.5">
        <span className={buttonVariants()}>{t("shareImage")}</span>
        <span className={buttonVariants({ variant: "outline" })}>{t("copyLink")}</span>
      </div>
    </>
  );
}
