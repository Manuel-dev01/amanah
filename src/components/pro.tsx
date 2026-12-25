"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { getPathname, useRouter } from "@/i18n/navigation";
import type { ProStatus } from "@/app/api/pro/route";
import { api } from "@/lib/client/api";
import { payAmanah } from "@/lib/client/pay-amanah";
import { usePersona } from "@/lib/client/persona";
import { changeRenewal, type RenewalAction } from "@/lib/client/renewal";
import { publicOrigin } from "@/lib/client/share";
import { useErrorText } from "@/lib/client/use-error-text";
import { PRICES, PRO_DAYS } from "@/lib/payments/terms";
import { insidePiApp } from "@/lib/pi/sdk";
import type { SalesNumbers } from "@/lib/sales/service";
import type { ShopAddress } from "@/lib/shops/service";
import { CopyButton } from "./copy-button";
import { Screen } from "./frame";
import { Icon } from "./icons";
import { ErrorLine, Notice } from "./notice";
import { Failed, Loading } from "./states";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

const GAINS = ["gainThings", "gainNumbers", "gainAddress", "gainSecond"] as const;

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
  const [busy, setBusy] = useState<"buy" | "renew" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<ProStatus>("/api/pro").then((next) => {
      setFailed(null);
      setStatus(next);
    }, setFailed);
  }, []);
  useEffect(load, [load]);

  /** `work` says what changed, so the page is right even if loading it again fails. */
  async function run(which: "buy" | "renew", work: () => Promise<Partial<ProStatus>>) {
    setBusy(which);
    setError(null);
    try {
      const changed = await work();
      setStatus((old) => old && { ...old, ...changed });
      load();
    } catch (failure) {
      console.warn("[pro]", failure);
      setError(errorText(failure));
    } finally {
      setBusy(null);
    }
  }

  if (!status) return failed ? <Failed error={failed} retry={load} /> : <Loading />;
  const { until, sales, open, shop, plan, wallet, renewal } = status;
  const buy = () =>
    run("buy", async () => ({
      until: (await payAmanah("pro_month", t("memo", { days: PRO_DAYS }))).proUntil,
    }));
  const renew = (action: RenewalAction) => {
    if (!plan) return;
    // Stopping has to happen from the wallet it's paid from, even if they changed it.
    const from = action === "start" ? wallet : (renewal?.wallet ?? wallet);
    // The contract charges a wallet, so it has to know whose it is.
    if (!from) return router.push("/wallet");
    void run("renew", async () => ({
      renewal: await changeRenewal(action, { plan, wallet: from, subId: renewal?.subId }),
    }));
  };
  const day = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "long" });
  const values = { amount: String(PRICES.pro_month), days: PRO_DAYS };
  const possible = Boolean(persona) || insidePiApp();
  return (
    <Screen
      title={t("title")}
      onBack={() => router.push("/settings")}
      actions={
        <>
          {error && <ErrorLine>{error}</ErrorLine>}
          {possible && plan && !renewal?.on && (
            <Button
              variant={until ? "outline" : "default"}
              onClick={() => renew("start")}
              disabled={busy !== null}
            >
              {busy === "renew" ? t("busy") : t("renewStart", values)}
            </Button>
          )}
          {open && possible && !renewal?.on && (
            <Button
              variant={until || plan ? "outline" : "default"}
              onClick={buy}
              disabled={busy !== null}
            >
              {busy === "buy"
                ? t("busy")
                : error && !plan
                  ? common("retry")
                  : t(until ? "extend" : "buy", values)}
            </Button>
          )}
          {possible && plan && renewal?.needsApproval && (
            <Button onClick={() => renew("extend")} disabled={busy !== null}>
              {busy ? t("busy") : t("renewExtend", { count: plan.months })}
            </Button>
          )}
          {possible && plan && renewal?.on && (
            <Button variant="outline" onClick={() => renew("stop")} disabled={busy !== null}>
              {busy ? t("busy") : t("renewStop")}
            </Button>
          )}
        </>
      }
    >
      <h1 className="text-3xl">
        {renewal?.on
          ? t(renewal.needsApproval ? "until" : "renewsOn", { date: day(renewal.endsAt) })
          : until
            ? t("until", { date: day(until) })
            : t("heading")}
      </h1>
      {renewal?.on && (
        <p>
          {renewal.needsApproval
            ? t("renewNeeds", { date: day(renewal.endsAt) })
            : t("renewLeft", { count: renewal.monthsLeft, amount: values.amount })}
        </p>
      )}
      {!until && <p>{t("price", values)}</p>}
      {plan && possible && !renewal?.on && (
        <p>
          {t("renewBody", { amount: values.amount, count: plan.months })}
          {until && ` ${t("renewToday")}`}
        </p>
      )}
      {sales && <Numbers sales={sales} />}
      {(until || shop) && (
        <Address
          key={shop?.address}
          shop={shop}
          canChoose={until !== null}
          onSaved={(next) => setStatus({ ...status, shop: next })}
        />
      )}
      {!until && (
        <ul className="border-b">
          {GAINS.map((gain) => (
            <li key={gain} className="flex gap-3 border-t py-3">
              <Icon name="check" />
              <span className="min-w-0">{t(gain)}</span>
            </li>
          ))}
        </ul>
      )}
      <Notice>
        <b>{t("fairTitle")}</b> {t("fairBody")}
      </Notice>
      {!open && <Notice className="font-semibold">{t("closed")}</Notice>}
      {open && !possible && <Notice className="font-semibold">{t("openInPi")}</Notice>}
    </Screen>
  );
}

function Address({
  shop,
  canChoose,
  onSaved,
}: {
  shop: ShopAddress | null;
  canChoose: boolean;
  onSaved: (shop: ShopAddress) => void;
}) {
  const t = useTranslations("Pro");
  const format = useFormatter();
  const errorText = useErrorText();
  const locale = useLocale();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `${publicOrigin()}/s/`;
  const url = shop && publicOrigin() + getPathname({ locale, href: `/s/${shop.address}` });

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<ShopAddress>("/api/pro", { method: "PATCH", json: { address: value } }));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl">{t("address")}</h2>
      {url ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <b className="min-w-0 flex-1 basis-48 break-all">{url}</b>
          <CopyButton text={url} label={t("address")} />
        </div>
      ) : (
        <p>{t("addressBody")}</p>
      )}
      {shop?.changeAt && (
        <p className="text-soft text-sm">
          {t("addressWait", {
            date: format.dateTime(new Date(shop.changeAt), { dateStyle: "long" }),
          })}
        </p>
      )}
      {canChoose && !shop?.changeAt && (
        <form onSubmit={save} className="flex flex-col gap-2">
          <Label htmlFor="address">{t(shop ? "addressNew" : "addressPick")}</Label>
          <Input
            id="address"
            value={value}
            maxLength={30}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error !== null}
            aria-describedby={error ? "address-hint address-error" : "address-hint"}
            onChange={(event) => setValue(event.target.value.toLowerCase().replace(/\s+/g, "-"))}
          />
          <p id="address-hint" className="text-soft text-sm break-words">
            {base}
            <b>{value || t("addressExample")}</b>
          </p>
          <p className="text-sm">{t("addressRule")}</p>
          {error && <ErrorLine id="address-error">{error}</ErrorLine>}
          <Button type="submit" variant="outline" disabled={busy || value === ""}>
            {t("addressSave")}
          </Button>
        </form>
      )}
    </section>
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
