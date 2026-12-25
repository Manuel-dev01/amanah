"use client";

import { useCallback, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { useRefresh } from "@/lib/client/use-refresh";
import type { OpenRequest, TradeListItem } from "@/lib/intents/service";
import type { PublicTrust } from "@/lib/trust/service";
import type { WalletStatus } from "@/lib/payments/terms";
import { ConnectFirst } from "./connect-wallet";
import { rowClass, TabScreen } from "./frame";
import { Icon, ProblemSign } from "./icons";
import { BusyLine, LineDrawing } from "./lines";
import { Face, People } from "./people";
import { Record, useWho } from "./record";
import { Button, buttonVariants } from "./ui/button";

interface Me {
  trust: PublicTrust;
  trades: TradeListItem[];
  open: OpenRequest[];
  wallet: WalletStatus;
}

const FIRST = 3;

export function Dashboard({ username }: { username: string }) {
  const t = useTranslations("Home");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  const invite = useTranslations("Invite");
  const who = useWho();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    () =>
      api<Me>("/api/me").then(
        (next) => {
          setFailed(false);
          setMe(next);
        },
        (error) => {
          console.warn("[home]", error);
          setFailed(true);
        },
      ),
    [],
  );
  useRefresh(load);

  const header = (
    <header className="flex flex-wrap items-center gap-x-3 px-4 pt-3 pb-1">
      <Face name={username} />
      <div className="min-w-0 flex-1 basis-32">
        <p className="display text-2xl break-words">{username}</p>
        <p className="min-h-5.5 text-sm break-words">{me && who(me.trust)}</p>
      </div>
      <Link
        href="/share"
        aria-label={trust("shareTitle")}
        className="grid size-12 shrink-0 place-items-center"
      >
        <Icon name="share" />
      </Link>
    </header>
  );

  // What we had is better than an error when only a later look failed.
  if (failed && !me) {
    return (
      <TabScreen header={header}>
        <div role="alert" className="flex flex-1 flex-col justify-center gap-3.5">
          <LineDrawing shape="broken" />
          <h1 className="text-3xl">{t("errorTitle")}</h1>
          <p>{t("errorBody")}</p>
        </div>
        <Button
          onClick={() => {
            setFailed(false);
            void load();
          }}
        >
          {common("retry")}
        </Button>
        <Link href="/receive" className={buttonVariants({ variant: "outline" })}>
          {t("paidAnyway")}
        </Link>
      </TabScreen>
    );
  }
  if (!me) {
    return (
      <TabScreen header={header}>
        <div role="status" className="flex flex-col gap-3.5">
          <BusyLine />
          <h1 className="text-xl">{t("loading")}</h1>
          <div className="bg-wash h-8 w-11/12 rounded-md" />
          <div className="bg-wash h-8 w-2/3 rounded-md" />
          <div className="bg-wash h-5 rounded-md" />
        </div>
      </TabScreen>
    );
  }
  return (
    <TabScreen header={header}>
      <MyRecord me={me} />
      {!me.wallet.address && me.wallet.open && <ConnectFirst />}
      <div className="pair">
        <Link href="/receive" className={buttonVariants()}>
          {t("getPaid")}
        </Link>
        <Link href="/scan" className={buttonVariants({ variant: "outline" })}>
          {t("scanToPay")}
        </Link>
      </div>
      {me.open.length > 0 && <Waiting requests={me.open} />}
      {me.trades.length > 0 && <Trades trades={me.trades} />}
      <Link href="/invite" className={rowClass("border-b font-semibold")}>
        <Icon name="invite" />
        <span className="flex-1">{invite("row")}</span>
        <Icon name="next" className="size-5" />
      </Link>
    </TabScreen>
  );
}

function MyRecord({ me }: { me: Me }) {
  const t = useTranslations("Home");
  const router = useRouter();
  if (me.trust.settledTrades === 0) {
    return (
      <section className="flex flex-1 flex-col justify-center gap-3">
        <People count={0} />
        <h1 className="text-3xl">{t("newTitle")}</h1>
        <p className="text-lg">{t("newBody")}</p>
      </section>
    );
  }
  const reported = me.trades.find((trade) => trade.role === "seller" && trade.status === "problem");
  return (
    <Record
      drawingFirst
      trust={me.trust}
      onProblem={() => router.push(reported ? `/trades/${reported.id}` : `/u/${me.trust.username}`)}
    />
  );
}

/** Payments they asked for and may have left the screen of. */
function Waiting({ requests }: { requests: OpenRequest[] }) {
  const t = useTranslations("Home");
  const common = useTranslations("Common");
  return (
    <section>
      <h2 className="pb-1 text-xl">{t("waiting")}</h2>
      <ul>
        {requests.map(({ id, amount, item, received }) => (
          <li key={id}>
            <Link href={`/receive?id=${id}`} className={rowClass("flex-wrap")}>
              <span className="min-w-0 flex-1 basis-32">
                <b className="block break-words">{item ?? t("waitingRow")}</b>
                {received && (
                  <span className="block break-words">{t("waitingPart", { received })}</span>
                )}
              </span>
              <b className="min-w-0 break-words">{common("pi", { amount })}</b>
              <Icon name="next" className="size-5" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Trades({ trades }: { trades: TradeListItem[] }) {
  const t = useTranslations("Home");
  const common = useTranslations("Common");
  const format = useFormatter();
  const [all, setAll] = useState(false);
  const shown = all ? trades : trades.slice(0, FIRST);
  return (
    <section>
      <h2 className="pb-1 text-xl">{t("recent")}</h2>
      <ul>
        {shown.map((trade) => {
          const name = trade.counterparty ?? common("someone");
          const date = format.dateTime(new Date(trade.settledAt), { dateStyle: "medium" });
          return (
            <li key={trade.id}>
              <Link href={`/trades/${trade.id}`} className={rowClass("flex-wrap")}>
                {trade.status === "problem" && <ProblemSign className="size-5" />}
                <span className="min-w-0 flex-1 basis-32">
                  <b className="block break-words">
                    {trade.role === "buyer" ? t("bought", { name }) : t("sold", { name })}
                  </b>
                  <span className="block break-words">
                    {trade.status ? `${date}. ${t(trade.status)}` : date}
                  </span>
                </span>
                <b className="min-w-0 break-words">{common("pi", { amount: trade.amount })}</b>
                <Icon name="next" className="size-5" />
              </Link>
            </li>
          );
        })}
      </ul>
      {!all && trades.length > FIRST && (
        <Button variant="link" size="sm" className="w-full" onClick={() => setAll(true)}>
          {t("showAll", { count: trades.length })}
        </Button>
      )}
    </section>
  );
}
