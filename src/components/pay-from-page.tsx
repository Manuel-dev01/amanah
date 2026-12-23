"use client";

import { useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { flushSync } from "react-dom";
import { useRouter } from "@/i18n/navigation";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { shareText } from "@/lib/client/share";
import type { ListingView } from "@/lib/listings/service";
import { insidePiHost, piReady, withTimeout } from "@/lib/pi/sdk";
import { CopyButton, useToast } from "./copy-button";
import { ListingPhoto } from "./listing-photo";
import { Button } from "./ui/button";

/**
 * Everything on a trust page that leads to paying. Paying needs Pi Browser: on
 * PiNet, Pi offers the download itself, and any other browser gets the steps.
 */
export function PayFromPage({
  username,
  url,
  listings,
  children,
}: {
  username: string;
  url: string;
  listings: ListingView[];
  children: ReactNode;
}) {
  const t = useTranslations("Trust");
  const common = useTranslations("Common");
  const router = useRouter();
  const [outside, setOutside] = useState(false);
  const steps = useRef<HTMLElement>(null);
  const [toast, say] = useToast();

  async function pay(listing?: string) {
    const target = `/u/${username}/pay${listing ? `?listing=${listing}` : ""}`;
    if (insidePiHost()) {
      try {
        const pi = await piReady(5000);
        const { hostApp } = await withTimeout("Host info", pi.getPiHostAppInfo(), 5000);
        if (hostApp === "pi-net") return await pi.showDownloadPiBrowserModal();
        return router.push(target);
      } catch (error) {
        console.warn("[pay]", error);
      }
    } else if (devPersonasEnabled()) {
      return router.push(target);
    }
    flushSync(() => setOutside(true));
    steps.current?.focus();
  }
  const share = () =>
    shareText(t("metaTitle", { name: username }), url).then(
      (how) => how === "copied" && say(common("linkCopied")),
      () => {},
    );

  return (
    <>
      <div className="border-line sticky bottom-0 z-10 border-t-2 bg-white pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:static md:border-0 md:py-0">
        <div className="page flex gap-2.5">
          <Button className="flex-1 md:flex-none md:px-8" onClick={() => pay()}>
            <span className="min-w-0 break-words">{t("payName", { name: username })}</span>
          </Button>
          <Button variant="outline" className="shrink-0" onClick={share}>
            {t("share")}
          </Button>
        </div>
      </div>
      {outside && (
        <section
          ref={steps}
          tabIndex={-1}
          aria-labelledby="how-to-pay"
          className="bg-wash py-5.5 outline-none"
        >
          <div className="page flex flex-col gap-3">
            <h2 id="how-to-pay" className="text-2xl">
              {t("onlyPi")}
            </h2>
            <ol className="list-decimal pl-5.5 text-lg">
              <li>{t("onlyPi1")}</li>
              <li>{t("onlyPi2")}</li>
              <li>{t("onlyPi3", { name: username })}</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="min-w-0 text-lg font-bold break-all">{url}</span>
              <CopyButton text={url} label={t("copyLink")} />
            </div>
          </div>
        </section>
      )}
      {children}
      {listings.length > 0 && (
        <section className="page">
          <h2 className="pb-2 text-3xl">{t("sells", { name: username })}</h2>
          <ul className="flex flex-wrap gap-x-8">
            {listings.map((item, i) => (
              <li key={item.id} className="border-line flex-[1_1_20rem] border-t-2 py-3.5">
                <div className="flex items-center gap-4">
                  <ListingPhoto item={item} tint={i} className="size-19" />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-sans text-lg font-bold tracking-normal break-words">
                      {item.title}
                    </h3>
                    {item.description && <p className="text-sm break-words">{item.description}</p>}
                  </div>
                  <span className="display text-2xl whitespace-nowrap">
                    {common("pi", { amount: item.price })}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3 w-full"
                  onClick={() => pay(item.id)}
                >
                  {t("payFor", { item: item.title })}
                </Button>
              </li>
            ))}
          </ul>
          <p className="text-soft pt-1.5 text-sm">{t("wroteThese", { name: username })}</p>
        </section>
      )}
      {toast}
    </>
  );
}
