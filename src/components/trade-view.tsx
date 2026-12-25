"use client";

import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { api, ApiFailure } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import { PI_NETWORK } from "@/lib/pi/network";
import type { TradeDetail } from "@/lib/trades/service";
import { rowClass, Screen } from "./frame";
import { Icon, ProblemSign } from "./icons";
import { ErrorLine, Notice } from "./notice";
import { ReportForm } from "./report-form";
import { ReportedProblem } from "./reported-problem";
import { Missing } from "./missing";
import { PiAmount } from "./pi-amount";
import { Facts } from "./record";
import { Failed, Loading } from "./states";
import { Button } from "./ui/button";

type View = "trade" | "report" | "problem";
export type Send = (path: string, init: { method: string; json?: unknown }) => Promise<boolean>;

const reported = (trade: TradeDetail) => trade.dispute !== null && !trade.dispute.withdrawn;

export function TradeView({ id }: { id: string }) {
  const t = useTranslations("Trade");
  const [trade, setTrade] = useState<TradeDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => {
    api<TradeDetail>(`/api/trades/${id}`).then(setTrade, setError);
  }, [id]);
  useEffect(load, [load]);

  if (error instanceof ApiFailure && error.status === 404) {
    return <Missing title={t("notFound")} body={t("notFoundBody")} />;
  }
  if (error) {
    return (
      <Failed
        error={error}
        retry={() => {
          setError(null);
          load();
        }}
      />
    );
  }
  if (!trade) return <Loading />;
  return <Loaded trade={trade} onChange={setTrade} />;
}

function Loaded({ trade, onChange }: { trade: TradeDetail; onChange: (t: TradeDetail) => void }) {
  const errorText = useErrorText();
  const [view, setView] = useState<View>(reported(trade) ? "problem" : "trade");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send: Send = async (path, init) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await api<TradeDetail>(`/api/trades/${trade.id}${path}`, init));
      return true;
    } catch (failure) {
      setError(errorText(failure));
      // It changed while this screen was open: show how it stands now.
      if (failure instanceof ApiFailure && (failure.status === 404 || failure.status === 409)) {
        await api<TradeDetail>(`/api/trades/${trade.id}`).then(onChange, () => {});
      }
      return false;
    } finally {
      setBusy(false);
    }
  };
  const open = (next: View) => {
    setError(null);
    setView(next);
  };

  if (view === "report") {
    return (
      <ReportForm
        trade={trade}
        busy={busy}
        error={error}
        onBack={() => open("trade")}
        onSend={async (json) => {
          if (await send("/dispute", { method: "POST", json })) setView("problem");
        }}
      />
    );
  }
  if (view === "problem" && reported(trade)) {
    return (
      <ReportedProblem
        trade={trade}
        busy={busy}
        error={error}
        send={send}
        onChange={onChange}
        onTrade={() => open("trade")}
      />
    );
  }
  return <Payment trade={trade} busy={busy} error={error} send={send} onOpen={open} />;
}

function Payment({
  trade,
  busy,
  error,
  send,
  onOpen,
}: {
  trade: TradeDetail;
  busy: boolean;
  error: string | null;
  send: Send;
  onOpen: (view: View) => void;
}) {
  const t = useTranslations("Trade");
  const common = useTranslations("Common");
  const home = useTranslations("Home");
  const format = useFormatter();
  const name = trade.counterparty ?? common("someone");
  const rate = (value: "good" | "problem") => send("/rating", { method: "PUT", json: { value } });
  const other = trade.role === "buyer" ? t("seller") : t("buyer");
  const canAnswer = trade.counterparty !== null && trade.feedbackOpen;

  return (
    <Screen heading title={t("title")} arrive>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <PiAmount amount={trade.amount} />
        <p className="text-sm font-bold">{trade.role === "buyer" ? t("sent") : t("received")}</p>
      </div>
      <Facts
        rows={[
          ...(trade.item ? [[t("item"), trade.item] as [string, string]] : []),
          [
            other,
            trade.counterpartyVerified && PI_NETWORK === "mainnet"
              ? t("verifiedName", { name })
              : name,
          ],
          [
            t("when"),
            format.dateTime(new Date(trade.settledAt), { dateStyle: "long", timeStyle: "short" }),
          ],
          [t("code"), trade.memo],
          [
            t("tx"),
            <span key="tx" className="text-xs break-all">
              {trade.txHash}
            </span>,
          ],
        ]}
      />
      {!trade.bothVerified && <Notice>{t(trade.paidSelf ? "paidSelf" : "notCounted")}</Notice>}
      {reported(trade) ? (
        <button
          type="button"
          onClick={() => onOpen("problem")}
          className={rowClass("text-problem border-problem rounded-lg border-2 px-3 font-bold")}
        >
          <ProblemSign />
          <span className="flex-1">{home("problem")}</span>
          <Icon name="next" className="size-5" />
        </button>
      ) : trade.myRating === null && canAnswer ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-2xl">{t("rateTitle")}</h2>
          <div className="pair">
            <Button variant="outline" disabled={busy} onClick={() => rate("good")}>
              <Icon name="check" />
              {t("good")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => onOpen("report")}>
              <Icon name="warning" />
              {t("problem")}
            </Button>
          </div>
          <p className="text-soft text-sm">
            {trade.role === "buyer" ? t("hintBuyer") : t("hintSeller")}
          </p>
        </section>
      ) : trade.myRating !== null ? (
        <section role="status" className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            {trade.myRating === "good" ? (
              <Icon name="check" className="size-8.5" />
            ) : (
              <ProblemSign className="size-8.5" />
            )}
            <h2 className="text-2xl">
              {trade.myRating === "good" ? t("saidGood") : t("saidProblem")}
            </h2>
          </div>
          {trade.feedbackOpen && (
            <div className="flex flex-col items-start">
              <Button
                variant={trade.myRating === "good" ? "link" : "outline"}
                size="sm"
                className={trade.myRating === "good" ? "px-0" : undefined}
                onClick={() => onOpen("report")}
              >
                {trade.myRating === "good" ? t("wrongAfterAll") : t("writeIt")}
              </Button>
              {trade.myRating === "problem" && (
                <Button
                  variant="link"
                  size="sm"
                  className="px-0"
                  disabled={busy}
                  onClick={() => rate("good")}
                >
                  {t("wellAfterAll")}
                </Button>
              )}
            </div>
          )}
        </section>
      ) : (
        trade.counterparty &&
        !trade.paidSelf && <p className="text-soft text-sm">{t("feedbackClosed")}</p>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
    </Screen>
  );
}
