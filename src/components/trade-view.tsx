"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { api } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import type { TradeDetail } from "@/lib/trades/service";
import { Notice } from "./notice";
import { Failed, Loading } from "./states";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

export function TradeView({ id }: { id: string }) {
  const [trade, setTrade] = useState<TradeDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => {
    api<TradeDetail>(`/api/trades/${id}`).then(setTrade, setError);
  }, [id]);
  useEffect(load, [load]);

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
  return <Detail trade={trade} onChange={setTrade} />;
}

function Detail({ trade, onChange }: { trade: TradeDetail; onChange: (t: TradeDetail) => void }) {
  const t = useTranslations("Trade");
  const common = useTranslations("Common");
  const format = useFormatter();
  const name = trade.counterparty ?? common("someone");
  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-xl font-bold break-words">
          {trade.role === "buyer" ? t("youPaid", { name }) : t("paidYou", { name })}
        </h1>
        <p className="text-5xl font-extrabold tracking-tight tabular-nums">
          {common("pi", { amount: trade.amount })}
        </p>
        <p className="text-muted-foreground mt-1">
          {t("settled", {
            date: format.dateTime(new Date(trade.settledAt), {
              dateStyle: "medium",
              timeStyle: "short",
            }),
          })}
        </p>
      </section>
      {!trade.bothVerified && <Notice>{t("notCounted")}</Notice>}
      {trade.counterparty && <Rating trade={trade} onChange={onChange} />}
      {trade.counterparty && <Dispute trade={trade} onChange={onChange} />}
      <dl className="bg-card space-y-3 rounded-xl p-4 text-sm">
        {trade.item && <Row label={t("item")}>{trade.item}</Row>}
        <Row label={t("memo")}>
          <span className="font-mono">{trade.memo}</span>
        </Row>
        <Row label={t("tx")}>
          <span className="font-mono break-all">{trade.txHash}</span>
        </Row>
      </dl>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Rating({ trade, onChange }: { trade: TradeDetail; onChange: (t: TradeDetail) => void }) {
  const t = useTranslations("Trade");
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function rate(value: "good" | "problem") {
    setBusy(true);
    setError(null);
    try {
      onChange(
        await api<TradeDetail>(`/api/trades/${trade.id}/rating`, {
          method: "PUT",
          json: { value },
        }),
      );
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  const options = [
    { value: "good", Icon: ThumbsUp },
    { value: "problem", Icon: ThumbsDown },
  ] as const;
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-extrabold tracking-tight">{t("rateTitle")}</h2>
      <div className="grid grid-cols-2 gap-3">
        {options.map(({ value, Icon }) => (
          <Button
            key={value}
            variant={trade.myRating === value ? "default" : "outline"}
            aria-pressed={trade.myRating === value}
            disabled={busy || !trade.feedbackOpen}
            onClick={() => rate(value)}
          >
            <Icon aria-hidden />
            {t(value)}
          </Button>
        ))}
      </div>
      <p role="status" className="text-muted-foreground text-sm">
        {!trade.feedbackOpen ? t("feedbackClosed") : trade.myRating ? t("ratingSaved") : null}
      </p>
      {error && (
        <Notice tone="danger" live>
          {error}
        </Notice>
      )}
    </section>
  );
}

function Dispute({ trade, onChange }: { trade: TradeDetail; onChange: (t: TradeDetail) => void }) {
  const t = useTranslations("Trade");
  const errorText = useErrorText();
  const [statement, setStatement] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { dispute } = trade;

  if (!dispute && !trade.feedbackOpen) return null;
  if (dispute && !dispute.canRespond) {
    const text = {
      open: t("disputeOpen"),
      reviewing: t("disputeReviewing"),
      resolved: t("disputeResolved"),
    }[dispute.status];
    return <Notice tone={dispute.status === "resolved" ? "info" : "caution"}>{text}</Notice>;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onChange(
        await api<TradeDetail>(`/api/trades/${trade.id}/dispute`, {
          method: dispute ? "PUT" : "POST",
          json: { statement },
        }),
      );
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="bg-card rounded-xl" open={dispute !== null}>
      <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold">
        {dispute ? t("disputeRespond") : t("disputeTitle")}
      </summary>
      <form onSubmit={submit} className="space-y-3 px-4 pb-4">
        <p>{t("disputeBody")}</p>
        <Label htmlFor="statement">{t("statement")}</Label>
        <Textarea
          id="statement"
          maxLength={2000}
          value={statement}
          onChange={(event) => setStatement(event.target.value)}
          aria-describedby="statement-hint"
        />
        <p id="statement-hint" className="text-muted-foreground text-sm">
          {t("statementHint")}
        </p>
        {error && (
          <Notice tone="danger" live>
            {error}
          </Notice>
        )}
        <Button type="submit" disabled={busy || statement.trim().length < 10}>
          {t("send")}
        </Button>
      </form>
    </details>
  );
}
