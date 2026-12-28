"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { useViewer } from "@/lib/client/session";
import type { TradeDetail } from "@/lib/trades/service";
import { Screen } from "./frame";
import { GiveBack } from "./give-back";
import { BusyLine } from "./lines";
import { ErrorLine, Notice } from "./notice";
import { Face, People } from "./people";
import { MIN_WORDS } from "./report-form";
import type { Send } from "./trade-view";
import { Button, buttonVariants } from "./ui/button";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

const POLL_MS = 5000;

interface Props {
  trade: TradeDetail;
  busy: boolean;
  error: string | null;
  send: Send;
  onChange: (trade: TradeDetail) => void;
  onTrade: () => void;
}

/** A report from the first word to the outcome. Which screen shows depends on whose turn it is. */
export function ReportedProblem(props: Props) {
  const { trade, busy, error, send, onChange, onTrade } = props;
  const t = useTranslations("Trade");
  const common = useTranslations("Common");
  const locale = useLocale();
  const dispute = trade.dispute!;
  const { proposal, myAnswer, theirAnswer } = dispute;
  const name = trade.counterparty ?? common("someone");
  const second = dispute.secondLook === "asked";
  const reading = dispute.status === "reviewing" && proposal === null;

  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(() => {
      if (!document.hidden) api<TradeDetail>(`/api/trades/${trade.id}`).then(onChange, () => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [reading, trade.id, onChange]);

  // Says which suggestion this answers, in case a newer one has replaced it.
  const answer = (accept: boolean) =>
    send("/dispute/answer", { method: "PUT", json: { accept, suggestion: proposal?.key } });
  const mine = trade.role === "seller";
  const giveBack = <GiveBack trade={trade} busy={busy} send={send} onChange={onChange} />;
  const footer = (
    <>
      {error && <ErrorLine>{error}</ErrorLine>}
      <Button variant="link" size="sm" onClick={onTrade}>
        {t("seePayment")}
      </Button>
    </>
  );
  const frame = (actions: ReactNode, children: ReactNode) => (
    <Screen
      key={`${dispute.status}-${proposal !== null}-${myAnswer}`}
      arrive
      title={t("reported")}
      actions={
        <>
          {actions}
          {footer}
        </>
      }
    >
      {!mine && trade.giveBack?.state === "asked" ? (
        <>
          {giveBack}
          {children}
        </>
      ) : (
        <>
          {children}
          {giveBack}
        </>
      )}
    </Screen>
  );

  if (dispute.status === "resolved") {
    const kept = trade.onRecord;
    return frame(
      <Link href="/" className={buttonVariants()}>
        {common("done")}
      </Link>,
      <>
        <TwoFaces other={name} />
        <h1 className="text-3xl">{myAnswer && theirAnswer ? t("bothAgree") : t("settledTitle")}</h1>
        <p className="text-lg break-words">
          {mine
            ? t(kept ? "staysMine" : "offMine")
            : t(kept ? "staysTheirs" : "offTheirs", { name })}
        </p>
        {trade.giveBack?.state !== "done" && <Notice>{t("noPiMoved")}</Notice>}
      </>,
    );
  }

  if (dispute.canRespond)
    return <AnswerForm {...props} name={name} footer={footer} giveBack={giveBack} />;

  const statements = (
    <>
      {dispute.openedByMe && dispute.mine && <Said said={dispute.mine} />}
      {dispute.theirs && <Said said={dispute.theirs} name={name} />}
      {!dispute.openedByMe && dispute.mine && <Said said={dispute.mine} />}
    </>
  );
  const onRecord = trade.onRecord && (
    <Notice>{mine ? t("onRecordMine") : t("onRecordTheirs", { name })}</Notice>
  );
  const takeBack = dispute.openedByMe && <TakeBack busy={busy} send={send} />;
  // The seller reported first, but only the buyer's word marks a record.
  const mark = trade.role === "buyer" &&
    trade.feedbackOpen &&
    !dispute.openedByMe &&
    trade.myRating !== "problem" && <MarkProblem busy={busy} send={send} />;

  if (dispute.status === "open") {
    return frame(
      takeBack,
      <>
        <h1 className="text-3xl">{t("waitingTitle")}</h1>
        <p>{t("waitingBody")}</p>
        {statements}
        <p className="border-line rounded-xl border-2 border-dashed p-3.5 break-words">
          {t("noAnswer", { name })}
        </p>
        {onRecord}
        {mark}
      </>,
    );
  }
  if (!proposal) {
    return frame(
      takeBack,
      <>
        <BusyLine />
        <h1 className="text-3xl">{t(second ? "secondReading" : "bothIn")}</h1>
        <p role="status">{t(second ? "secondReadingBody" : "bothInBody")}</p>
        {statements}
        {onRecord}
        {mark}
      </>,
    );
  }
  if (myAnswer === false || theirAnswer === false) {
    return frame(
      <>
        {dispute.secondLook === "open" && (
          <Button disabled={busy} onClick={() => send("/dispute/second", { method: "POST" })}>
            {t("secondAsk")}
          </Button>
        )}
        {myAnswer === false && theirAnswer !== false && (
          <Button variant="outline" disabled={busy} onClick={() => answer(true)}>
            {t("agreeAfterAll")}
          </Button>
        )}
        {takeBack}
      </>,
      <>
        <People count={1} perRow={2} width={170} className="max-w-43" />
        <h1 className="text-3xl">{t("person")}</h1>
        <p className="text-lg">{t("personBody")}</p>
        {dispute.secondLook === "open" && <Notice>{t("secondBody")}</Notice>}
        {onRecord}
        {mark}
      </>,
    );
  }

  const favour =
    proposal.outcome === "shared"
      ? "shared"
      : (proposal.outcome === "mine") === (trade.role === "buyer")
        ? "buyer"
        : "seller";
  const summary = proposal.summary[locale] ?? proposal.summary.en;
  return frame(
    myAnswer === null ? (
      <>
        <Button disabled={busy} onClick={() => answer(true)}>
          {t("agree")}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => answer(false)}>
          {t("disagree")}
        </Button>
      </>
    ) : (
      <Button variant="outline" disabled={busy} onClick={() => answer(false)}>
        {t("disagreeAfterAll")}
      </Button>
    ),
    <>
      {statements}
      <section className="border-line flex flex-col gap-1.5 rounded-2xl border-3 p-3.5">
        <p className="text-soft text-sm font-bold">{t(second ? "bySecond" : "byAi")}</p>
        <h1 className="text-2xl">{t(`outcome.${favour}`)}</h1>
        {summary && <p className="text-sm break-words">{summary}</p>}
      </section>
      <p role="status" className="text-sm font-semibold">
        {myAnswer ? t("youAgreed", { name }) : t("counts")}
      </p>
      {mark}
    </>,
  );
}

function MarkProblem({ busy, send }: { busy: boolean; send: Send }) {
  const t = useTranslations("Trade");
  return (
    <Notice className="flex flex-col items-start gap-2">
      <p>{t("alsoProblem")}</p>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => send("/rating", { method: "PUT", json: { value: "problem" } })}
      >
        {t("markProblem")}
      </Button>
    </Notice>
  );
}

function Said({ said, name }: { said: { text: string; at: string }; name?: string }) {
  const t = useTranslations("Trade");
  const format = useFormatter();
  const viewer = useViewer();
  return (
    <div className="flex gap-3">
      <Face name={name ?? viewer ?? ""} className="size-11" />
      <div className="min-w-0 flex-1">
        <p className="text-sm break-words">
          <b>{name ?? t("you")}</b>,{" "}
          {format.dateTime(new Date(said.at), { day: "numeric", month: "long" })}
        </p>
        <p className="pt-1 break-words whitespace-pre-line">{said.text}</p>
      </div>
    </div>
  );
}

function TwoFaces({ other }: { other: string }) {
  const viewer = useViewer();
  return (
    <div className="flex items-center justify-center pt-4">
      <Face name={viewer ?? ""} className="size-21" />
      <svg viewBox="0 0 90 20" aria-hidden className="block w-22">
        <path
          className="line-draw"
          pathLength={1}
          d="M3 10c14-8 28 8 42 0s28-8 42 0"
          fill="none"
          stroke="var(--color-line)"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </svg>
      <Face name={other} className="size-21" />
    </div>
  );
}

/** Two taps, because after 90 days it can't be reported again. */
function TakeBack({ busy, send }: { busy: boolean; send: Send }) {
  const t = useTranslations("Trade");
  const [sure, setSure] = useState(false);
  return sure ? (
    <>
      <p role="status" className="text-sm">
        {t("takeBackSure")}
      </p>
      <Button
        variant="danger"
        disabled={busy}
        onClick={() => send("/dispute", { method: "DELETE" })}
      >
        {t("takeBackYes")}
      </Button>
    </>
  ) : (
    <Button variant="outline" onClick={() => setSure(true)}>
      {t("takeBack")}
    </Button>
  );
}

function AnswerForm({
  trade,
  busy,
  send,
  name,
  footer,
  giveBack,
}: Props & { name: string; footer: ReactNode; giveBack: ReactNode }) {
  const t = useTranslations("Trade");
  const [statement, setStatement] = useState("");
  const [short, setShort] = useState(false);
  const theirs = trade.dispute?.theirs;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (statement.trim().length < MIN_WORDS) return setShort(true);
    void send("/dispute", { method: "PUT", json: { statement: statement.trim() } });
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col">
      <Screen
        title={t("reported")}
        actions={
          <>
            <Button type="submit" disabled={busy}>
              {t("sendAnswer")}
            </Button>
            {footer}
          </>
        }
      >
        <h1 className="text-3xl break-words">{t("answerTitle", { name })}</h1>
        <p>{t("answerBody")}</p>
        {theirs && <Said said={theirs} name={name} />}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="answer">{t("yourSide")}</Label>
          <Textarea
            id="answer"
            maxLength={2000}
            value={statement}
            aria-invalid={short}
            aria-describedby={short ? "answer-error" : undefined}
            onChange={(event) => {
              setStatement(event.target.value);
              setShort(false);
            }}
          />
          {short && <ErrorLine id="answer-error">{t("tooShort")}</ErrorLine>}
        </div>
        {trade.onRecord && trade.role === "seller" && <Notice>{t("onRecordMine")}</Notice>}
        {trade.role === "buyer" &&
          (trade.myRating === "problem" ? (
            <Notice>{t("saidProblem")}</Notice>
          ) : (
            trade.feedbackOpen && <MarkProblem busy={busy} send={send} />
          ))}
        {giveBack}
      </Screen>
    </form>
  );
}
