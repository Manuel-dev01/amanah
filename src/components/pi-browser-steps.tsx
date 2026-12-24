import type { Ref } from "react";
import { useTranslations } from "next-intl";
import { CopyButton } from "./copy-button";

/** How to get to this page in Pi Browser, for someone who is somewhere else. */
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
        <ol className="list-decimal pl-5.5 text-lg">
          <li>{t("onlyPi1")}</li>
          <li>{t("onlyPi2")}</li>
          <li>{last}</li>
        </ol>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="min-w-0 text-lg font-bold break-all">{url}</span>
          <CopyButton text={url} label={t("copyLink")} />
        </div>
      </div>
    </section>
  );
}
