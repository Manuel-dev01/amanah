"use client";

import { useCallback, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { askLater, putOff } from "@/lib/client/later";
import { useErrorText } from "@/lib/client/use-error-text";
import { useRefresh } from "@/lib/client/use-refresh";
import type { OpenRequest, TradeListItem } from "@/lib/intents/service";
import type { TeamItem } from "@/lib/listings/service";
import type { PublicTrust } from "@/lib/trust/service";
import type { WalletStatus } from "@/lib/payments/terms";
import { AskBuyer } from "./ask-buyer";
import { AddWalletFirst } from "./connect-wallet";
import { rowClass, Screen, TabScreen } from "./frame";
import { Icon, ProblemSign } from "./icons";
import { BusyLine, LineDrawing } from "./lines";
import { ErrorLine } from "./notice";
import { Face, People } from "./people";
import { ProblemDetails, Record, RecordNotes, useWho } from "./record";
import { Button, buttonVariants } from "./ui/button";

interface Me {
  trust: PublicTrust;
  trades: TradeListItem[];
  open: OpenRequest[];
  wallet: WalletStatus;
  /** Something small from the Amanah team, for people who haven't traded yet. */
  tryItem: TeamItem | null;
}

const FIRST = 3;

export function Dashboard({ username }: { username: string }) {
  const t = useTranslations("Home");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  const invite = useTranslations("Invite");
  const examples = useTranslations("Examples");
  const who = useWho();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const [showProblem, setShowProblem] = useState(false);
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
  if (showProblem) {
    return (
      <Screen arrive title={trust("aboutProblem")} onBack={() => setShowProblem(false)}>
        <ProblemDetails trust={me.trust} />
      </Screen>
    );
  }
  return (
    <TabScreen header={header}>
      <GiveBackAsks trades={me.trades} />
      <DidItArrive trades={me.trades} onAnswered={load} />
      <MyRecord me={me} onProblem={() => setShowProblem(true)} />
      {!me.wallet.address && !me.wallet.payout && (
        <AddWalletFirst returning={me.wallet.returning} />
      )}
      <div className="pair">
        <Link href="/receive" className={buttonVariants()}>
          {t("getPaid")}
        </Link>
        <Link href="/scan" className={buttonVariants({ variant: "outline" })}>
          {t("scanToPay")}
        </Link>
      </div>
      {me.tryItem && <TryIt item={me.tryItem} />}
      {me.open.length > 0 && <Waiting requests={me.open} />}
      {me.trades.length > 0 && <Trades trades={me.trades} />}
      {me.trust.settledTrades === 0 && (
        <Link href="/examples/try" className={rowClass("font-semibold")}>
          <Icon name="list" />
          <span className="flex-1">{examples("try.title")}</span>
          <Icon name="next" className="size-5" />
        </Link>
      )}
      <Link href="/invite" className={rowClass("border-b font-semibold")}>
        <Icon name="invite" />
        <span className="flex-1">{invite("row")}</span>
        <Icon name="next" className="size-5" />
      </Link>
    </TabScreen>
  );
}

/** A seller waits for their word before sending the Pi back. */
function GiveBackAsks({ trades }: { trades: TradeListItem[] }) {
  const t = useTranslations("GiveBack");
  const common = useTranslations("Common");
  const trade = trades.find(({ giveBackAsks }) => giveBackAsks);
  if (!trade) return null;
  return (
    <section className="border-line flex flex-col gap-2.5 rounded-2xl border-3 p-3.5">
      <h2 className="text-2xl break-words">
        {t("offer", { name: trade.counterparty ?? common("someone") })}
      </h2>
      <Link href={`/trades/${trade.id}`} className={buttonVariants()}>
        {t("answer")}
      </Link>
    </section>
  );
}

/**
 * The question everything else rests on, so it comes first. One at a time, and
 * the oldest first, since that one has most likely come by now.
 */
function DidItArrive({
  trades,
  onAnswered,
}: {
  trades: TradeListItem[];
  onAnswered: () => Promise<unknown>;
}) {
  const t = useTranslations("Home");
  const words = useTranslations("Trade");
  const common = useTranslations("Common");
  const errorText = useErrorText();
  const [later, setLater] = useState(putOff);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = trades.filter(({ id, status }) => status === "rate" && !later.includes(id));
  const trade = open[open.length - 1];
  if (!trade) return null;
  const name = trade.counterparty ?? common("someone");
  const { id, amount, item } = trade;

  async function arrived() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/trades/${id}/rating`, { method: "PUT", json: { value: "good" } });
      await onAnswered();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="border-line flex flex-col gap-2.5 rounded-2xl border-3 p-3.5">
      <h2 className="text-2xl">{t("arrivedTitle")}</h2>
      <p className="font-semibold break-words">
        {item ? t("arrivedItem", { item, amount, name }) : t("arrivedPlain", { amount, name })}
      </p>
      <p className="text-sm">{t("arrivedWhy", { name })}</p>
      {error && <ErrorLine>{error}</ErrorLine>}
      <Button onClick={arrived} disabled={busy}>
        <Icon name="check" />
        {words("arrived")}
      </Button>
      <div className="pair">
        <Button
          variant="link"
          size="sm"
          onClick={() => {
            askLater(id);
            setLater(putOff().concat(id));
          }}
        >
          {t("arrivedLater")}
        </Button>
        <Link href={`/trades/${id}`} className={buttonVariants({ variant: "link", size: "sm" })}>
          {words("problem")}
        </Link>
      </div>
    </section>
  );
}

function MyRecord({ me, onProblem }: { me: Me; onProblem: () => void }) {
  const t = useTranslations("Home");
  const router = useRouter();
  if (me.trust.settledTrades === 0) {
    return (
      <section className="flex flex-1 flex-col justify-center gap-3">
        <People count={0} />
        <h1 className="text-3xl">{t("newTitle")}</h1>
        <p className="text-lg">{t("newBody")}</p>
        <RecordNotes trust={me.trust} />
      </section>
    );
  }
  const reported = me.trades.find((trade) => trade.role === "seller" && trade.status === "problem");
  return (
    <Record
      drawingFirst
      trust={me.trust}
      onProblem={reported ? () => router.push(`/trades/${reported.id}`) : onProblem}
    />
  );
}

/** One real, tiny purchase, so nobody needs a friend to see how this works. */
function TryIt({ item: { id, seller, title, price } }: { item: TeamItem }) {
  const t = useTranslations("Home");
  return (
    <section className="bg-wash flex flex-col gap-2.5 rounded-2xl p-3.5">
      <h2 className="text-xl">{t("tryTitle")}</h2>
      <p className="text-sm break-words">{t("tryBody", { title, amount: price })}</p>
      <Link
        href={`/u/${seller}/pay?listing=${id}`}
        className={buttonVariants({ size: "sm", variant: "outline" })}
      >
        {t("tryButton")}
      </Link>
    </section>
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
        {requests.map(({ id, amount, item, received, asked }) => (
          <li key={id}>
            <Link href={`/receive?id=${id}`} className={rowClass("flex-wrap")}>
              <span className="min-w-0 flex-1 basis-32">
                <b className="block break-words">{item ?? t("waitingRow")}</b>
                {asked && <span className="block break-words">{t("waitingAsk")}</span>}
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

const SAID = {
  rate: "askArrived",
  waiting: "waitingWord",
  good: "arrived",
  problem: "problem",
} as const;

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
                    {trade.status ? `${date}. ${t(SAID[trade.status])}` : date}
                  </span>
                </span>
                <b className="min-w-0 break-words">{common("pi", { amount: trade.amount })}</b>
                <Icon name="next" className="size-5" />
              </Link>
              {trade.status === "waiting" && (
                <AskBuyer
                  code={trade.shortCode}
                  name={name}
                  variant="link"
                  className="mb-2 h-auto min-h-12 justify-start px-0 text-left"
                />
              )}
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
