"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { QrCode, ScanLine } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { usePersona } from "@/lib/client/persona";
import type { TradeListItem } from "@/lib/intents/service";
import type { PublicTrust } from "@/lib/trust/service";
import { Failed, Loading } from "./states";
import { TrustSummary } from "./trust-summary";
import { buttonVariants } from "./ui/button";

interface Me {
  trust: PublicTrust;
  trades: TradeListItem[];
  hasWallet: boolean;
}

/** Shows the dashboard to signed-in people and `children` to everyone else. */
export function HomeSignedIn({ children }: { children: ReactNode }) {
  const persona = usePersona();
  return persona ? <Dashboard key={persona} /> : <>{children}</>;
}

function Dashboard() {
  const t = useTranslations("Home");
  const common = useTranslations("Common");
  const format = useFormatter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    setError(null);
    api<Me>("/api/me").then(setMe, setError);
  }, []);
  useEffect(() => {
    api<Me>("/api/me").then(setMe, setError);
  }, []);

  if (error) return <Failed error={error} retry={load} />;
  if (!me) return <Loading />;

  return (
    <div className="space-y-8">
      <section className="bg-card rounded-xl p-4">
        <h1 className="sr-only">{t("viewPage")}</h1>
        <TrustSummary trust={me.trust} />
        <Link
          href={`/u/${me.trust.username}`}
          className={buttonVariants({ variant: "secondary", className: "mt-4 w-full" })}
        >
          {t("viewPage")}
        </Link>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Link
          href="/receive"
          className={buttonVariants({ className: "min-h-28 flex-col text-lg [&_svg]:size-8" })}
        >
          <QrCode aria-hidden />
          {t("getPaid")}
        </Link>
        <Link
          href="/scan"
          className={buttonVariants({ className: "min-h-28 flex-col text-lg [&_svg]:size-8" })}
        >
          <ScanLine aria-hidden />
          {t("scanToPay")}
        </Link>
      </div>

      <section>
        <h2 className="text-xl font-extrabold tracking-tight">{t("recent")}</h2>
        {me.trades.length === 0 ? (
          <p className="text-muted-foreground mt-2">{t("noTrades")}</p>
        ) : (
          <ul className="bg-card mt-3 divide-y rounded-xl">
            {me.trades.map((trade) => {
              const name = trade.counterparty ?? common("someone");
              return (
                <li key={trade.id}>
                  <Link
                    href={`/trades/${trade.id}`}
                    className="flex min-h-16 items-center justify-between gap-4 px-4 py-3"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold break-words">
                        {trade.role === "buyer" ? t("bought", { name }) : t("sold", { name })}
                      </span>
                      <span className="text-muted-foreground block truncate text-sm">
                        {trade.item ? `${trade.item} · ` : ""}
                        {format.dateTime(new Date(trade.settledAt), { dateStyle: "medium" })}
                      </span>
                    </span>
                    <span className="shrink-0 font-bold tabular-nums">
                      {trade.role === "buyer" ? "−" : "+"}
                      {common("pi", { amount: trade.amount })}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
