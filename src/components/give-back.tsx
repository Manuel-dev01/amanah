"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { api } from "@/lib/client/api";
import { PI_NETWORK } from "@/lib/pi/network";
import { walletLink } from "@/lib/pi/wallet-link";
import type { TradeDetail } from "@/lib/trades/service";
import { Icon } from "./icons";
import { Notice } from "./notice";
import type { Send } from "./trade-view";
import { Button, buttonVariants } from "./ui/button";

const POLL_MS = 6000;

/**
 * Giving the Pi back after a problem, on both people's screens. The seller sends
 * it from their own wallet. The blockchain shows it came.
 */
export function GiveBack({
  trade,
  busy,
  send,
  onChange,
}: {
  trade: TradeDetail;
  busy: boolean;
  send: Send;
  onChange: (trade: TradeDetail) => void;
}) {
  const t = useTranslations("GiveBack");
  const pay = useTranslations("Pay");
  const common = useTranslations("Common");
  const format = useFormatter();
  const [looked, setLooked] = useState(false);
  const { giveBack, id } = trade;
  const state = giveBack?.state;
  const seller = trade.role === "seller";

  // The seller waits for the buyer's word, and both of them for the Pi.
  const watching = state === "ready" || (seller && (state === "asked" || state === "elsewhere"));
  useEffect(() => {
    if (!watching) return;
    const look = state === "ready" ? { method: "PATCH" } : undefined;
    const path = `/api/trades/${id}${look ? "/give-back" : ""}`;
    const timer = setInterval(() => {
      if (!document.hidden) api<TradeDetail>(path, look).then(onChange, () => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [watching, state, id, onChange]);

  if (!giveBack) return null;
  const name = trade.counterparty ?? common("someone");
  const confirm = (mine: boolean) => send("/give-back", { method: "PUT", json: { mine } });
  const end = giveBack.wallet?.slice(-6) ?? "";

  if (state === "done") {
    const date = format.dateTime(new Date(giveBack.at!), { dateStyle: "long" });
    return (
      <section role="status" className="bg-wash flex gap-3 rounded-2xl p-3.5">
        <Icon name="check" className="mt-0.5 size-7" />
        <div className="min-w-0">
          <h2 className="text-xl break-words">{t(seller ? "doneMine" : "doneTheirs", { name })}</h2>
          <p>
            {giveBack.amount && `${common("pi", { amount: giveBack.amount })}, ${date}. `}
            {t("proof")}
          </p>
        </div>
      </section>
    );
  }
  const box = "border-line flex flex-col gap-2.5 rounded-2xl border-3 p-3.5";
  if (!seller) {
    return (
      <section className={box}>
        <h2 className="text-2xl break-words">{t("offer", { name })}</h2>
        {state === "ready" ? (
          <>
            <p role="status">{t("coming", { end })}</p>
          </>
        ) : (
          <>
            <p>{state === "asked" ? t("isYours", { end }) : t("notYours", { name })}</p>
            {state === "asked" && <Notice>{t("exchange")}</Notice>}
            <Button disabled={busy} onClick={() => confirm(true)}>
              {t("yes")}
            </Button>
            {state === "asked" && (
              <Button variant="outline" disabled={busy} onClick={() => confirm(false)}>
                {t("no")}
              </Button>
            )}
          </>
        )}
      </section>
    );
  }
  return (
    <section className={box}>
      <h2 className="text-2xl">{t("title")}</h2>
      {state === "open" && (
        <>
          <p>{t("body")}</p>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => send("/give-back", { method: "POST" })}
          >
            {t("start")}
          </Button>
        </>
      )}
      {state === "asked" && (
        <>
          <p role="status">{t("asked", { name })}</p>
        </>
      )}
      {state === "elsewhere" && <Notice tone="care">{t("elsewhere", { name })}</Notice>}
      {state === "ready" && giveBack.amount && giveBack.wallet && (
        <>
          <p>{t("ready", { amount: giveBack.amount, end })}</p>
          {PI_NETWORK === "testnet" && (
            <Notice tone="care">
              <b>{pay("testTitle")}</b> {pay("filledTest")}
            </Notice>
          )}
          <a
            href={walletLink({ address: giveBack.wallet, amount: giveBack.amount })}
            target="_blank"
            rel="noopener"
            className={buttonVariants()}
          >
            {pay("openWallet")}
          </a>
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setLooked(false);
              if (await send("/give-back", { method: "PATCH" })) setLooked(true);
            }}
          >
            {pay("haveSent")}
          </Button>
          {looked && (
            <p role="status" className="font-semibold">
              {t("notYet")}
            </p>
          )}
        </>
      )}
    </section>
  );
}
