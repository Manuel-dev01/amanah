"use client";

import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import type { ProStatus } from "@/app/api/pro/route";
import { api } from "@/lib/client/api";
import { payAmanah } from "@/lib/client/pay-amanah";
import { usePersona } from "@/lib/client/persona";
import { useErrorText } from "@/lib/client/use-error-text";
import { PRICES, PRO_DAYS } from "@/lib/payments/terms";
import { insidePiApp } from "@/lib/pi/sdk";
import type { SalesNumbers } from "@/lib/sales/service";
import { Screen } from "./frame";
import { Icon } from "./icons";
import { ErrorLine, Notice } from "./notice";
import { Failed, Loading } from "./states";
import { Button } from "./ui/button";

const GAINS = ["gainThings", "gainNumbers"] as const;

/** What Pro adds and costs, and for people who have it, how the shop is doing. */
export function ProView() {
  const t = useTranslations("Pro");
  const common = useTranslations("Common");
  const format = useFormatter();
  const errorText = useErrorText();
  const persona = usePersona();
  const router = useRouter();
  const [status, setStatus] = useState<ProStatus | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<ProStatus>("/api/pro").then((next) => {
      setFailed(null);
      setStatus(next);
    }, setFailed);
  }, []);
  useEffect(load, [load]);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      await payAmanah("pro_month", t("memo", { days: PRO_DAYS }));
      load();
    } catch (failure) {
      console.warn("[pro]", failure);
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  if (!status) return failed ? <Failed error={failed} retry={load} /> : <Loading />;
  const { until, sales, open } = status;
  const values = { amount: String(PRICES.pro_month), days: PRO_DAYS };
  const possible = Boolean(persona) || insidePiApp();
  return (
    <Screen
      title={t("title")}
      onBack={() => router.push("/settings")}
      actions={
        <>
          {error && <ErrorLine>{error}</ErrorLine>}
          {open && possible && (
            <Button variant={until ? "outline" : "default"} onClick={buy} disabled={busy}>
              {busy ? t("busy") : error ? common("retry") : t(until ? "extend" : "buy", values)}
            </Button>
          )}
        </>
      }
    >
      <h1 className="text-3xl">
        {until
          ? t("until", { date: format.dateTime(new Date(until), { dateStyle: "long" }) })
          : t("heading")}
      </h1>
      {sales && <Numbers sales={sales} />}
      {!until && (
        <>
          <ul className="border-b">
            {GAINS.map((gain) => (
              <li key={gain} className="flex gap-3 border-t py-3">
                <Icon name="check" />
                <span className="min-w-0">{t(gain)}</span>
              </li>
            ))}
          </ul>
          <p>{t("price", values)}</p>
        </>
      )}
      <Notice>
        <b>{t("fairTitle")}</b> {t("fairBody")}
      </Notice>
      {!open && <Notice className="font-semibold">{t("closed")}</Notice>}
      {open && !possible && <Notice className="font-semibold">{t("openInPi")}</Notice>}
    </Screen>
  );
}

function Numbers({ sales }: { sales: SalesNumbers }) {
  const t = useTranslations("Pro");
  const common = useTranslations("Common");
  const { now, before, best, cameBack } = sales;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl">{t("numbers")}</h2>
      <div>
        <p className="display text-5xl break-words">{common("pi", { amount: now.received })}</p>
        <p className="text-soft text-sm">{t("before", { amount: before.received })}</p>
      </div>
      <p className="text-lg">{t("sales", { sales: now.sales, buyers: now.buyers })}</p>
      {now.buyers > 0 && <p>{t("cameBack", { count: cameBack })}</p>}
      {best.length > 0 && (
        <div>
          <h3 className="pb-1 text-lg font-bold">{t("best")}</h3>
          <ul>
            {best.map(({ item, sales: sold, received }) => (
              <li key={item} className="flex justify-between gap-3 border-t py-2.5">
                <span className="min-w-0 break-words">
                  <b>{item}</b>
                  <span className="text-soft block text-sm">{t("sold", { count: sold })}</span>
                </span>
                <span className="shrink-0 font-bold">{common("pi", { amount: received })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
