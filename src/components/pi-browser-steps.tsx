import type { Ref } from "react";
import { useTranslations } from "next-intl";
import { CopyButton } from "./copy-button";
import { QrCode } from "./qr-code";
import { buttonVariants } from "./ui/button";

/**
 * The way into Pi Browser from anywhere else. A pinet.com link opens there by
 * itself on a phone that has it, and otherwise says where to get it. A computer
 * can't, so it shows a code for the phone. Copying the address always works.
 */
export function PiBrowserSteps({
  title,
  last,
  url,
  ref,
}: {
  title: string;
  /** What to do once the page is open there. */
  last: string;
  url: string;
  ref?: Ref<HTMLElement>;
}) {
  const t = useTranslations("Trust");
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby="pi-browser-steps"
      className="bg-wash py-5.5 outline-none"
    >
      <div className="page flex flex-col gap-3">
        <h2 id="pi-browser-steps" className="text-2xl">
          {title}
        </h2>
        <a
          href={url}
          target="_top"
          className={buttonVariants({ className: "self-stretch pointer-fine:hidden" })}
        >
          {t("openPi")}
        </a>
        <div className="hidden flex-wrap items-center gap-5 pointer-fine:flex">
          <div className="w-full max-w-44">
            <QrCode value={url} label={t("scanPi")} />
          </div>
          <p className="min-w-0 flex-1 basis-48 text-lg font-bold">{t("scanPi")}</p>
        </div>
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">
            {t("openPiStuck")}
          </summary>
          <ol className="list-decimal pb-3 pl-5.5 text-lg">
            <li>{t("onlyPi1")}</li>
            <li>{t("onlyPi2")}</li>
            <li>{last}</li>
          </ol>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="min-w-0 text-lg font-bold break-all">{url}</span>
            <CopyButton text={url} label={t("copyLink")} />
          </div>
        </details>
      </div>
    </section>
  );
}
