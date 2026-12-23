"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import type { DisputeReason } from "@/lib/db/schema";
import type { TradeDetail } from "@/lib/trades/service";
import { Screen } from "./frame";
import { ErrorLine, Notice } from "./notice";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

const REASONS: DisputeReason[] = ["never_came", "late", "not_as_described", "other"];
export const MIN_WORDS = 10;

export function ReportForm({
  trade,
  busy,
  error,
  onBack,
  onSend,
}: {
  trade: TradeDetail;
  busy: boolean;
  error: string | null;
  onBack: () => void;
  onSend: (report: { reason: DisputeReason; statement: string }) => void;
}) {
  const t = useTranslations("Trade");
  const isBuyer = trade.role === "buyer";
  // The reasons are about goods, so a seller just writes what happened.
  const [reason, setReason] = useState<DisputeReason | null>(isBuyer ? null : "other");
  const [statement, setStatement] = useState("");
  const [missing, setMissing] = useState<"reason" | "words" | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason) return setMissing("reason");
    if (statement.trim().length < MIN_WORDS) return setMissing("words");
    onSend({ reason, statement: statement.trim() });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col">
      <Screen
        arrive
        title={t("reportTitle")}
        onBack={onBack}
        actions={
          <Button type="submit" disabled={busy}>
            {t("sendReport")}
          </Button>
        }
      >
        <h1 className="text-3xl" id="wrong">
          {t("wentWrong")}
        </h1>
        {isBuyer && (
          <div role="radiogroup" aria-labelledby="wrong" className="flex flex-col gap-2">
            {REASONS.map((value) => (
              <label
                key={value}
                className="border-line has-checked:bg-sky has-focus-visible:outline-ink flex min-h-13 items-center gap-3 rounded-lg border-2 px-3.5 py-1.5 font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2"
              >
                <input
                  type="radio"
                  name="reason"
                  value={value}
                  checked={reason === value}
                  onChange={() => {
                    setReason(value);
                    setMissing(null);
                  }}
                  className="border-line size-5.5 shrink-0 appearance-none rounded-full border-2 bg-white outline-none checked:border-7"
                />
                {t(`reason.${value}`)}
              </label>
            ))}
          </div>
        )}
        {missing === "reason" && <ErrorLine>{t("pickReason")}</ErrorLine>}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="statement">{t("ownWords")}</Label>
          <Textarea
            id="statement"
            maxLength={2000}
            value={statement}
            aria-invalid={missing === "words"}
            aria-describedby={missing === "words" ? "statement-error" : undefined}
            onChange={(event) => {
              setStatement(event.target.value);
              setMissing(null);
            }}
          />
          {missing === "words" && <ErrorLine id="statement-error">{t("tooShort")}</ErrorLine>}
        </div>
        <Notice tone="care">
          <b>{t("cantReturn")}</b> {isBuyer ? t("reportShows") : t("reportSeller")}
        </Notice>
        {error && <ErrorLine>{error}</ErrorLine>}
      </Screen>
    </form>
  );
}
