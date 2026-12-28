"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import type { TradeDetail } from "@/lib/trades/service";
import { MAX_PRAISE, PRAISE, type Praise as Phrase } from "@/lib/trust/praise";
import { Icon } from "./icons";
import type { Send } from "./trade-view";
import { buttonVariants } from "./ui/button";

/** After "It arrived": a kind word in one tap, and the way back to the shop. */
export function AfterArrival({
  trade: { praise, sellerShop: shop, counterparty: name },
  busy,
  send,
}: {
  trade: TradeDetail;
  busy: boolean;
  send: Send;
}) {
  const t = useTranslations("Praise");
  const picked = praise?.picked ?? [];
  const toggle = (phrase: Phrase) =>
    send("/praise", {
      method: "PUT",
      json: {
        praise: picked.includes(phrase)
          ? picked.filter((one) => one !== phrase)
          : [...picked, phrase],
      },
    });
  return (
    <>
      {name && praise && (praise.open || picked.length > 0) && (
        <fieldset disabled={busy || !praise.open} className="flex flex-col gap-2 border-t pt-3">
          <legend className="contents">
            <span className="font-semibold">{t("title")}</span>
          </legend>
          <p className="text-soft text-sm">{t("hint", { name })}</p>
          <div className="flex flex-wrap gap-2">
            {PRAISE.map((phrase) => {
              const on = picked.includes(phrase);
              return (
                <button
                  key={phrase}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && picked.length >= MAX_PRAISE}
                  onClick={() => toggle(phrase)}
                  className={cn(
                    "border-line flex min-h-12 items-center gap-2 rounded-full border-3 px-4 font-semibold disabled:opacity-50",
                    on && "bg-line text-white",
                  )}
                >
                  {on && <Icon name="check" className="size-5" />}
                  {t(`phrase.${phrase}`)}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {name && shop && (shop.things > 0 || shop.canBePaid) && (
        <div className="flex flex-col gap-2 border-t pt-3">
          {shop.things > 0 && (
            <Link href={`/u/${name}`} className={buttonVariants({ variant: "outline" })}>
              {t("seeShop", { name })}
            </Link>
          )}
          {shop.canBePaid && (
            <Link
              href={`/u/${name}/pay`}
              className={buttonVariants({
                variant: shop.things > 0 ? "link" : "outline",
                size: "sm",
              })}
            >
              {t("payAgain", { name })}
            </Link>
          )}
        </div>
      )}
    </>
  );
}
