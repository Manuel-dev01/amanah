"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import { ErrorLine } from "./notice";
import { Button } from "./ui/button";

const REASONS = ["banned", "scam", "misleading", "offensive"] as const;

/** Lets signed-in people say that something shouldn't be on sale here. */
export function ListingReport({ id, title }: { id: string; title: string }) {
  const t = useTranslations("Trust");
  const errorText = useErrorText();
  const [state, setState] = useState<"closed" | "open" | "busy" | "sent">("closed");
  const [error, setError] = useState<string | null>(null);

  async function report(reason: (typeof REASONS)[number]) {
    setState("busy");
    setError(null);
    try {
      await api(`/api/listings/${id}/report`, { method: "POST", json: { reason } });
      setState("sent");
    } catch (failure) {
      setError(errorText(failure));
      setState("open");
    }
  }

  if (state === "sent") {
    return (
      <p role="status" className="pt-2 text-sm font-semibold">
        {t("reported")}
      </p>
    );
  }
  return (
    <div className="flex flex-col items-start pt-1">
      <Button
        variant="link"
        size="sm"
        className="text-soft px-0 text-sm"
        aria-label={`${t("report")}: ${title}`}
        aria-expanded={state !== "closed"}
        onClick={() => setState(state === "closed" ? "open" : "closed")}
      >
        {t("report")}
      </Button>
      {state !== "closed" && (
        <fieldset className="flex w-full flex-col gap-2" disabled={state === "busy"}>
          <legend className="pb-2 text-sm font-semibold">{t("reportTitle")}</legend>
          {REASONS.map((reason) => (
            <Button key={reason} variant="outline" size="sm" onClick={() => report(reason)}>
              {t(`reportReason.${reason}`)}
            </Button>
          ))}
          {error && <ErrorLine>{error}</ErrorLine>}
        </fieldset>
      )}
    </div>
  );
}
