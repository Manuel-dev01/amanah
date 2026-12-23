"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { api } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import type { TradeDetail } from "@/lib/trades/service";
import { Notice } from "./notice";
import { Button } from "./ui/button";

const POLL_MS = 5000;

/** Where a dispute stands, and the mediator's suggestion once there is one. */
export function DisputeStatus({
  trade,
  onChange,
}: {
  trade: TradeDetail;
  onChange: (t: TradeDetail) => void;
}) {
  const t = useTranslations("Trade");
  const locale = useLocale();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { dispute } = trade;
  const waitingForMediator = dispute?.status === "reviewing" && dispute.proposal === null;

  useEffect(() => {
    if (!waitingForMediator) return;
    const timer = setInterval(() => {
      if (!document.hidden) api<TradeDetail>(`/api/trades/${trade.id}`).then(onChange, () => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waitingForMediator, trade.id, onChange]);

  if (!dispute) return null;

  async function send(path: string, init: { method: string; json?: unknown }) {
    setBusy(true);
    setError(null);
    try {
      onChange(await api<TradeDetail>(`/api/trades/${trade.id}/dispute${path}`, init));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  const { proposal } = dispute;
  const resolved = dispute.status === "resolved";
  const refused = dispute.myAnswer === false || dispute.theirAnswer === false;
  const text = {
    open: t("disputeOpen"),
    reviewing: t("disputeReviewing"),
    resolved: t("disputeResolved"),
  }[dispute.status];
  return (
    <section className="space-y-4">
      {(!proposal || resolved) && (
        <Notice tone={resolved ? "info" : "caution"} live>
          {text}
        </Notice>
      )}
      {proposal && !resolved && (
        <div className="bg-card space-y-3 rounded-xl p-4">
          <h2 className="text-xl font-extrabold tracking-tight">{t("proposalTitle")}</h2>
          <p className="font-semibold">{t(`proposal_${proposal.outcome}`)}</p>
          <p>{proposal.summary[locale] ?? proposal.summary.en}</p>
          <p className="text-muted-foreground text-sm">{t("proposalBy")}</p>
          <div className="grid grid-cols-2 gap-3">
            {[true, false].map((accept) => (
              <Button
                key={String(accept)}
                variant={dispute.myAnswer === accept ? "default" : "outline"}
                aria-pressed={dispute.myAnswer === accept}
                disabled={busy}
                onClick={() => send("/answer", { method: "PUT", json: { accept } })}
              >
                {accept ? t("agree") : t("disagree")}
              </Button>
            ))}
          </div>
          <p role="status" className="text-sm">
            {refused ? t("personReviews") : dispute.myAnswer ? t("waitingOther") : null}
          </p>
        </div>
      )}
      {dispute.openedByMe && !resolved && (
        <Button variant="ghost" disabled={busy} onClick={() => send("", { method: "DELETE" })}>
          {t("withdraw")}
        </Button>
      )}
      {error && (
        <Notice tone="danger" live>
          {error}
        </Notice>
      )}
    </section>
  );
}
