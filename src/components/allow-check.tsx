"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { findMine } from "@/lib/client/recount";
import type { TradeDetail } from "@/lib/trades/service";
import { Icon } from "./icons";
import { Switch } from "./switch";
import type { Send } from "./trade-view";

/**
 * For a buyer whose seller lets people check their record: their own phone looks
 * whether their answer is in the list, and they choose whether others may look
 * their payment up. Off until they say so.
 */
export function AllowCheck({ trade, send }: { trade: TradeDetail; send: Send }) {
  const t = useTranslations("Check");
  const [there, setThere] = useState<boolean | null>(null);
  const { counterparty: name, id, check } = trade;
  const shown = check !== null;
  useEffect(() => {
    if (!name || !shown) return;
    let left = false;
    findMine(name, id).then(
      (found) => !left && setThere(found),
      (error) => console.warn("[check]", error),
    );
    return () => {
      left = true;
    };
  }, [name, id, shown]);
  if (!name || !check) return null;
  return (
    <section className="flex flex-col gap-2 border-t pt-3">
      <p role="status" className="min-h-6 font-semibold break-words">
        {there === true && (
          <span className="flex gap-2">
            <Icon name="check" className="size-6 shrink-0" />
            {t("mineThere", { name })}
          </span>
        )}
        {there === false && <span className="text-problem">{t("mineMissing", { name })}</span>}
      </p>
      {trade.counts && !trade.leftOut && (
        <Switch
          label={t("allow")}
          hint={t("allowHint")}
          on={check.allowed}
          onChange={(allow) => send("/check", { method: "PUT", json: { allow } })}
        />
      )}
    </section>
  );
}
