"use client";

import { useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { flushSync } from "react-dom";
import { useRouter } from "@/i18n/navigation";
import { reachPiBrowser } from "@/lib/client/pi-net";
import { shareText } from "@/lib/client/share";
import type { ListingView } from "@/lib/listings/service";
import { useToast } from "./copy-button";
import { ListingPhoto } from "./listing-photo";
import { ListingReport } from "./listing-report";
import { PiBrowserSteps } from "./pi-browser-steps";
import { Button } from "./ui/button";

/** Goes to the pay screen in Pi Browser, or shows the way there. */
function usePay(username: string) {
  const router = useRouter();
  const [outside, setOutside] = useState(false);
  const steps = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  async function pay(listing?: string) {
    setBusy(true);
    const where = await reachPiBrowser().finally(() => setBusy(false));
    if (where === "inside") {
      return router.push(`/u/${username}/pay${listing ? `?listing=${listing}` : ""}`);
    }
    if (where === "offered") return;
    flushSync(() => setOutside(true));
    steps.current?.focus();
  }
  return { pay, busy, outside, steps };
}

/** The one button on the page of a single thing. */
export function PayForItem({
  username,
  listing,
  canBePaid,
  url,
}: {
  username: string;
  listing: ListingView;
  canBePaid: boolean;
  url: string;
}) {
  const t = useTranslations("Trust");
  const pay = useTranslations("Pay");
  const { pay: go, busy, outside, steps } = usePay(username);
  if (!canBePaid) return <p className="font-semibold">{t("cantPayYet", { name: username })}</p>;
  return (
    <>
      <Button onClick={() => go(listing.id)} disabled={busy}>
        {pay("payAmount", { amount: listing.price })}
      </Button>
      {outside && (
        <div className="-mx-5 md:mx-0">
          <PiBrowserSteps
            ref={steps}
            title={t("onlyPi")}
            last={t("onlyPi3", { name: username })}
            url={url}
          />
        </div>
      )}
    </>
  );
}

/**
 * Everything on a trust page that leads to paying. Paying needs Pi Browser: on
 * PiNet, Pi offers the download itself, and any other browser gets the steps.
 */
export function PayFromPage({
  username,
  canBePaid,
  url,
  listings,
  children,
}: {
  username: string;
  /** False until they connect a wallet: there is nowhere to send the Pi yet. */
  canBePaid: boolean;
  url: string;
  listings: ListingView[];
  children: ReactNode;
}) {
  const t = useTranslations("Trust");
  const common = useTranslations("Common");
  const { pay, busy, outside, steps } = usePay(username);
  const [toast, say] = useToast();

  const share = () =>
    shareText(t("metaTitle", { name: username }), url).then(
      (how) => how === "copied" && say(common("linkCopied")),
      () => say(common("copyFailed")),
    );

  return (
    <>
      <div className="border-line sticky bottom-0 z-10 border-t-2 bg-white pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:static md:border-0 md:py-0">
        <div className="page flex flex-wrap gap-2.5">
          {canBePaid ? (
            <Button
              className="flex-1 basis-32 md:flex-none md:px-8"
              onClick={() => pay()}
              disabled={busy}
            >
              <span className="min-w-0 break-words">{t("payName", { name: username })}</span>
            </Button>
          ) : (
            <p className="flex-1 basis-48 self-center text-sm font-semibold">
              {t("cantPayYet", { name: username })}
            </p>
          )}
          <Button variant="outline" className="grow md:grow-0" onClick={share}>
            {t("share")}
          </Button>
        </div>
      </div>
      {outside && (
        <PiBrowserSteps
          ref={steps}
          title={t("onlyPi")}
          last={t("onlyPi3", { name: username })}
          url={url}
        />
      )}
      {children}
      {listings.length > 0 && (
        <section className="page">
          <h2 className="pb-2 text-3xl">{t("sells", { name: username })}</h2>
          <ul className="flex flex-wrap gap-x-8">
            {listings.map((item, i) => (
              <li
                key={item.id}
                className="border-line min-w-0 flex-[1_1_min(20rem,100%)] border-t-2 py-3.5"
              >
                <div className="flex flex-wrap items-center gap-x-4">
                  <ListingPhoto item={item} tint={i} className="size-19" />
                  <div className="min-w-0 flex-1 basis-24">
                    <h3 className="font-sans text-lg font-bold tracking-normal break-words">
                      {item.title}
                    </h3>
                    {item.description && <p className="text-sm break-words">{item.description}</p>}
                  </div>
                  <span className="display min-w-0 text-2xl break-words">
                    {common("pi", { amount: item.price })}
                  </span>
                </div>
                {canBePaid && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3 w-full"
                    onClick={() => pay(item.id)}
                    disabled={busy}
                  >
                    <span className="min-w-0 break-words">{t("payFor", { item: item.title })}</span>
                  </Button>
                )}
                <ListingReport id={item.id} title={item.title} />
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
