"use client";

import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import type { TradeDetail } from "@/lib/trades/service";
import { AllowCheck } from "./allow-check";
import { AskBuyer } from "./ask-buyer";
import { rowClass, Screen } from "./frame";
import { GiveBack } from "./give-back";
import { Icon, ProblemSign } from "./icons";
import { ErrorLine, Notice } from "./notice";
import { ReportForm } from "./report-form";
import { ReportedProblem } from "./reported-problem";
import { Missing } from "./missing";
import { PiAmount } from "./pi-amount";
import { AfterArrival } from "./praise";
import { Facts } from "./record";
import { Failed, Loading } from "./states";
import { Button, buttonVariants } from "./ui/button";

type View = "trade" | "report" | "problem";
export const LEFT_OUT = { returned: "leftOutReturned", small: "leftOutSmall" } as const;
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
  return (
    <Payment
      trade={trade}
      busy={busy}
      error={error}
      send={send}
      onOpen={open}
      onChange={onChange}
    />
  );
}

function Payment({
  trade,
  busy,
  error,
  send,
  onOpen,
  onChange,
}: {
  trade: TradeDetail;
  busy: boolean;
  error: string | null;
  send: Send;
  onOpen: (view: View) => void;
  onChange: (trade: TradeDetail) => void;
}) {
  const t = useTranslations("Trade");
  const common = useTranslations("Common");
  const home = useTranslations("Home");
  const format = useFormatter();
  const name = trade.counterparty ?? common("someone");
  const rate = (value: "good" | "problem") => send("/rating", { method: "PUT", json: { value } });
  const isBuyer = trade.role === "buyer";
  const wallet = useTranslations("Wallet");
  const until = format.dateTime(new Date(trade.feedbackUntil), { dateStyle: "long" });
  const other = isBuyer ? t("seller") : t("buyer");
  const canAnswer = trade.counterparty !== null && trade.feedbackOpen;

  const question = (
    <section className="flex flex-col gap-3">
      <h2 className="text-2xl">{t(isBuyer ? "arrivedTitle" : "rateTitle")}</h2>
      <div className="pair">
        <Button variant="outline" disabled={busy} onClick={() => rate("good")}>
          <Icon name="check" />
          {t(isBuyer ? "arrived" : "good")}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => onOpen("report")}>
          <Icon name="warning" />
          {t("problem")}
        </Button>
      </div>
      <p className="text-soft text-sm">
        {t(isBuyer ? "hintBuyer" : "hintSeller", { date: until })}
      </p>
    </section>
  );
  // A buyer who followed the seller's link came to answer this, so it goes first.
  const asking = isBuyer && canAnswer && trade.myRating === null && !reported(trade);

  return (
    <Screen heading title={t("title")} arrive>
      {asking && (
        <p className="text-lg font-semibold break-words">
          {trade.item
            ? home("arrivedItem", { item: trade.item, amount: trade.amount, name })
            : home("arrivedPlain", { amount: trade.amount, name })}
        </p>
      )}
      {asking && question}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <PiAmount amount={trade.amount} />
        <p className="text-sm font-bold">{trade.role === "buyer" ? t("sent") : t("received")}</p>
      </div>
      <Facts
        rows={[
          ...(trade.item ? [[t("item"), trade.item] as [string, string]] : []),
          [other, name],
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
      {!trade.counts ? (
        <Notice>{t(trade.paidSelf ? "paidSelf" : trade.team ? "teamSale" : "notCounted")}</Notice>
      ) : trade.leftOut ? (
        <Notice>{t(LEFT_OUT[trade.leftOut])}</Notice>
      ) : (
        !trade.buyerLinked && (
          <Notice className="flex flex-col items-start gap-1">
            {isBuyer ? t("linkBuyer") : t("linkSeller", { name })}
            {isBuyer && (
              <Link
                href="/wallet"
                className={buttonVariants({ variant: "link", size: "sm", className: "px-0" })}
              >
                {wallet("linkTitle")}
              </Link>
            )}
          </Notice>
        )
      )}
      {!isBuyer && trade.counts && !reported(trade) && (
        <SellerWaits trade={trade} name={name} canAsk={canAnswer} />
      )}
      {trade.giveBack && (!reported(trade) || trade.giveBack.state === "done") && (
        <GiveBack trade={trade} busy={busy} send={send} onChange={onChange} />
      )}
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
        !asking && question
      ) : trade.myRating !== null ? (
        <section role="status" className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            {trade.myRating === "good" ? (
              <Icon name="check" className="size-8.5" />
            ) : (
              <ProblemSign className="size-8.5" />
            )}
            <h2 className="text-2xl">
              {trade.myRating === "problem"
                ? t("saidProblem")
                : t(isBuyer ? "saidArrived" : "saidGood")}
            </h2>
          </div>
          {isBuyer &&
            trade.myRating === "good" &&
            trade.counts &&
            trade.buyerLinked &&
            !trade.leftOut && <p>{t("joined", { name })}</p>}
          <AfterArrival trade={trade} busy={busy} send={send} />
          <AllowCheck trade={trade} send={send} />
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
                  {t(isBuyer ? "arrivedAfterAll" : "wellAfterAll")}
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

/** Whether the buyer has spoken yet, and a way to ask them. */
function SellerWaits({
  trade,
  name,
  canAsk,
}: {
  trade: TradeDetail;
  name: string;
  canAsk: boolean;
}) {
  const t = useTranslations("Trade");
  if (trade.buyerSaid === "good") {
    return (
      <div className="flex items-center gap-3">
        <Icon name="check" className="size-8.5" />
        <p className="min-w-0 text-lg font-bold break-words">{t("sellerHas", { name })}</p>
      </div>
    );
  }
  if (trade.buyerSaid !== null || !canAsk) return null;
  return (
    <Notice className="flex flex-col gap-2.5">
      <p>{t("sellerWaits", { name })}</p>
      <AskBuyer code={trade.shortCode} name={name} />
    </Notice>
  );
}
