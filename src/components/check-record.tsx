"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { checkRecord, type CheckedRecord } from "@/lib/client/check-record";
import { Icon } from "./icons";
import { ErrorLine } from "./notice";
import { Button } from "./ui/button";

/**
 * Lets anyone check, on their own phone, that this record is what was saved on
 * Pi's blockchain. `now` is what the page says today.
 */
export function CheckRecord({
  name,
  now,
  title,
}: {
  name: string;
  now: { people: number; trades: number; problems: number };
  title?: string;
}) {
  const t = useTranslations("Trust");
  const format = useFormatter();
  const [state, setState] = useState<"idle" | "busy" | "failed" | CheckedRecord>("idle");

  async function check() {
    setState("busy");
    try {
      const result = await checkRecord(name);
      setState(result ?? "failed");
    } catch (error) {
      console.warn("[check]", error);
      setState("failed");
    }
  }

  const done = typeof state === "object" ? state : null;
  return (
    <section className="page flex flex-col items-start gap-2.5">
      <h2 className="text-3xl">{title ?? t("checkTitle")}</h2>
      <p className="max-w-[40em] text-lg text-pretty">{t("checkBody", { name })}</p>
      <div role="status" className="max-w-[40em]">
        {done?.matches && (
          <div className="flex gap-3">
            <Icon name="check" className="mt-0.5 size-7" />
            <div className="min-w-0">
              <p className="text-lg font-bold">{t("checkMatches")}</p>
              <p>
                {t("checkSaved", {
                  date: format.dateTime(new Date(done.savedAt), { dateStyle: "long" }),
                  people: done.record.people,
                  trades: done.record.trades,
                  problems: done.record.problems,
                })}
              </p>
              {(done.record.trades !== now.trades ||
                done.record.people !== now.people ||
                done.record.problems !== now.problems) && <p>{t("checkSince")}</p>}
            </div>
          </div>
        )}
      </div>
      {done && !done.matches && <ErrorLine>{t("checkDiffers")}</ErrorLine>}
      {state === "failed" && <ErrorLine>{t("checkFailed")}</ErrorLine>}
      {!done && (
        <Button variant="outline" onClick={check} disabled={state === "busy"}>
          {t(state === "busy" ? "checkBusy" : "checkButton")}
        </Button>
      )}
    </section>
  );
}
