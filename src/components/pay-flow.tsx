"use client";

import { useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { payPerson } from "@/lib/client/pay-person";
import { getPersona } from "@/lib/client/persona";
import { signIn } from "@/lib/client/pi-sign-in";
import { getSession, useViewer } from "@/lib/client/session";
import { useErrorText } from "@/lib/client/use-error-text";
import { useBuyerStage, useIntent } from "@/lib/client/use-intent";
import { useWallet } from "@/lib/client/use-wallet";
import type { IntentView } from "@/lib/intents/view";
import { fromStroops, toStroops } from "@/lib/money";
import { PI_NETWORK } from "@/lib/pi/network";
import { insidePiApp } from "@/lib/pi/sdk";
import type { WalletStatus } from "@/lib/payments/terms";
import { ConnectWallet } from "./connect-wallet";
import { CopyButton } from "./copy-button";
import { Actions, Screen } from "./frame";
import { Icon } from "./icons";
import { BusyLine, LineDrawing, ProgressLine } from "./lines";
import { ErrorLine, Notice } from "./notice";
import { PaidBanner } from "./paid-banner";
import { People } from "./people";
import { PersonHead, ProblemDetails, Record } from "./record";
import { SignInToCount } from "./sign-in-gate";
import { Button, buttonVariants } from "./ui/button";

/**
 * Paying with a button, signed in Pi Wallet. On for Testnet, where spike S1 is
 * run. On Mainnet it stays off until that shows it works on real phones.
 */
const WALLET_PAY =
  process.env.NEXT_PUBLIC_PAY_PATH_A === "1" ||
  (PI_NETWORK === "testnet" && process.env.NEXT_PUBLIC_PAY_PATH_A !== "0");
const PI_WALLET_URL = "https://wallet.pinet.com";

type View = "review" | "problem" | "wallet" | "hand" | "unseen";

export function PayFlow({ initial }: { initial: IntentView }) {
  const t = useTranslations("Pay");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  const { intent, check } = useIntent(initial);
  const [view, setView] = useState<View>("review");
  const [checking, setChecking] = useState(false);
  /** What had arrived when the buyer last said they'd sent something. */
  const [hadArrived, setHadArrived] = useState<string | null>(null);
  const viewer = useViewer();
  const { seller } = intent;
  const isBuyer = viewer !== seller.username;
  /** Set while the buyer connects a wallet first, and what they do after it. */
  const [connecting, setConnecting] = useState<{ status: WalletStatus; next: View } | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorText = useErrorText();
  const locale = useLocale();

  const reading = view === "review" || view === "problem";
  const waiting = intent.status !== "paid" && isBuyer && viewer !== undefined;
  useBuyerStage(intent.id, waiting ? (reading ? "seen" : "paying") : null);

  // Once more of it arrives that is news, and the amount still owed takes over.
  const unseen = view === "unseen" && intent.underpaidAmount === hadArrived;
  async function lookNow() {
    if (!unseen) setHadArrived(intent.underpaidAmount);
    setView("unseen");
    setChecking(true);
    // A failed look is the same news as an empty one: we can't see it yet.
    await check().catch((error) => console.warn("[pay]", error));
    setChecking(false);
  }
  // The wallet pays the full amount, so it isn't offered for the rest.
  const canUseWallet =
    WALLET_PAY &&
    viewer !== undefined &&
    intent.underpaidAmount === null &&
    (getPersona() !== null || insidePiApp());
  /** One button for all of it: signing in, connecting a wallet, then paying. */
  async function payWithWallet() {
    setError(null);
    setSent(false);
    setView("wallet");
    try {
      if (!getPersona() && !getSession()) await signIn(locale);
      const status = await api<WalletStatus>("/api/wallet");
      if (!status.address) {
        setView("review");
        setConnecting({ status, next: "wallet" });
        return;
      }
      if ((await payPerson(intent.id)) === "unknown") return void lookNow();
      setSent(true);
      await check().catch(() => {}); // It keeps looking by itself anyway.
    } catch (failure) {
      console.warn("[pay]", failure);
      setError(errorText(failure));
    }
  }

  if (intent.status === "paid") return <Sent intent={intent} before={initial} />;
  if (unseen) {
    return <Unseen checking={checking} onCheck={lookNow} onNotSent={() => setView("review")} />;
  }
  if (intent.underpaidAmount) {
    return (
      <Owe
        intent={intent}
        received={intent.underpaidAmount}
        checking={checking}
        onCheck={lookNow}
      />
    );
  }
  if (intent.status !== "open") {
    return (
      <Screen
        arrive
        title={t("title")}
        className="justify-center"
        actions={
          <>
            <Link href="/scan" className={buttonVariants()}>
              {t("scanAgain")}
            </Link>
            <Button variant="link" size="sm" onClick={lookNow} disabled={checking}>
              {t("alreadyPaid")}
            </Button>
          </>
        }
      >
        <LineDrawing shape="broken" />
        <h1 className="text-3xl">{t("expired")}</h1>
        <p className="text-lg">{t("expiredBody", { name: seller.username })}</p>
      </Screen>
    );
  }
  if (connecting) {
    const { status, next } = connecting;
    return (
      <ConnectWallet
        status={status}
        onBack={() => setConnecting(null)}
        onDone={() => {
          setConnecting(null);
          if (next === "wallet") void payWithWallet();
        }}
      />
    );
  }
  if (view === "problem") {
    return (
      <Screen
        arrive
        title={trust("aboutProblem")}
        onBack={() => setView("review")}
        actions={<Button onClick={() => setView("review")}>{trust("backToSeller")}</Button>}
      >
        <ProblemDetails trust={seller} />
      </Screen>
    );
  }
  if (view === "wallet") {
    const byHand = (
      <Button variant="link" size="sm" onClick={() => setView("hand")}>
        {t("byHand")}
      </Button>
    );
    return (
      <Screen
        key={error ? "failed" : "wallet"}
        arrive
        title={t(error ? "title" : "waitTitle")}
        onBack={() => setView("review")}
        className="justify-center"
        actions={
          error ? (
            <>
              <Button onClick={payWithWallet}>{common("retry")}</Button>
              {byHand}
            </>
          ) : sent ? (
            <Button variant="outline" onClick={lookNow} disabled={checking}>
              {t("checkNow")}
            </Button>
          ) : (
            byHand
          )
        }
      >
        {error ? (
          <>
            <LineDrawing shape="broken" />
            <h1 className="text-3xl">{t("failedHeading")}</h1>
            <ErrorLine>{error}</ErrorLine>
          </>
        ) : (
          <>
            <BusyLine />
            <div role="status" className="flex flex-col gap-3">
              <h1 className="text-3xl">{t(sent ? "sentHeading" : "approveHeading")}</h1>
              <p className="text-lg">
                {sent
                  ? t("sentBody")
                  : t("approveBody", { amount: intent.amount, name: seller.username })}
              </p>
            </div>
            {!sent && <Notice>{t("approveSlow")}</Notice>}
          </>
        )}
      </Screen>
    );
  }
  if (view === "hand") {
    return (
      <ByHand
        intent={intent}
        checking={checking}
        onBack={() => setView("review")}
        onSent={lookNow}
        onWallet={canUseWallet ? payWithWallet : null}
      >
        <SignInToCount name={seller.username} />
        {viewer && isBuyer && (
          <ConnectToCount
            key={viewer}
            name={seller.username}
            onStart={(status) => setConnecting({ status, next: "hand" })}
          />
        )}
      </ByHand>
    );
  }

  return (
    <Screen
      arrive={reading && intent !== initial}
      title={t("isThis")}
      className="gap-2.5"
      actions={null}
    >
      <PersonHead trust={seller} />
      <Record trust={seller} onProblem={() => setView("problem")} />
      {/* On a short phone this must not cover the record it is about. */}
      <Actions className="border-line -mx-4 mt-auto -mb-4 border-t-2 pt-2 [@media(max-height:44rem)]:static">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <span className="min-w-0 text-sm break-words">{intent.item}</span>
          <span className="display text-4xl whitespace-nowrap">{intent.amount} Pi</span>
        </div>
        <Link
          href={`/shield?with=${encodeURIComponent(seller.username)}`}
          className="flex min-h-12 items-center gap-2.5 border-y text-sm font-semibold"
        >
          <Icon name="message" />
          <span className="flex-1">{t("check")}</span>
          <Icon name="next" className="size-5" />
        </Link>
        <Final>{t("finalWho")}</Final>
        <Button onClick={canUseWallet ? payWithWallet : () => setView("hand")}>
          {t("payAmount", { amount: intent.amount })}
        </Button>
        {canUseWallet && (
          <Button variant="link" size="sm" onClick={() => setView("hand")}>
            {t("byHand")}
          </Button>
        )}
      </Actions>
    </Screen>
  );
}

/** Amanah knows a buyer by their wallet. Without one the payment can't count. */
function ConnectToCount({
  name,
  onStart,
}: {
  name: string;
  onStart: (status: WalletStatus) => void;
}) {
  const t = useTranslations("Wallet");
  const { wallet } = useWallet();
  if (!wallet || wallet.address || !wallet.open) return null;
  return (
    <Notice className="flex flex-col gap-2.5">
      <p>{t("countNote", { name })}</p>
      <Button size="sm" variant="outline" onClick={() => onStart(wallet)}>
        {t("homeButton")}
      </Button>
    </Notice>
  );
}

function Final({ children }: { children: ReactNode }) {
  const t = useTranslations("Pay");
  return (
    <p className="flex gap-2.5 text-sm">
      <Icon name="warning" />
      <span className="min-w-0">
        <b>{t("final")}</b> {children}
      </span>
    </p>
  );
}

function CopyStep({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="border-line flex items-center gap-2.5 rounded-xl border-2 py-2.5 pr-2.5 pl-3.5">
      <dl className="min-w-0 flex-1">
        <dt className="text-soft text-sm">{label}</dt>
        <dd className={small ? "text-sm font-bold break-all" : "text-xl font-bold break-all"}>
          {value}
        </dd>
      </dl>
      <CopyButton text={value.replace(/ Pi$/, "")} label={label} />
    </div>
  );
}

/**
 * Everything to do in Pi Wallet, in order. Amanah can't open the payment there
 * with these filled in, so this has to say plainly where each one goes.
 */
function HandSteps({ intent, amount }: { intent: IntentView; amount: string }) {
  const t = useTranslations("Pay");
  const name = intent.seller.username;
  return (
    <>
      {PI_NETWORK === "testnet" && (
        <Notice tone="care">
          <b>{t("testTitle")}</b> {t("testBody")}
        </Notice>
      )}
      <ol className="flex flex-col gap-5">
        <HandStep number={1} text={t("handAddress", { name })}>
          <CopyStep label={t("stepAddress", { name })} value={intent.sellerWallet} small />
        </HandStep>
        <HandStep number={2} text={t("handDetails")}>
          <CopyStep label={t("stepAmount")} value={`${amount} Pi`} />
          <CopyStep label={t("stepMemo")} value={intent.memo} />
        </HandStep>
        <HandStep number={3} text={t("handOpen")}>
          <a
            href={PI_WALLET_URL}
            target="_blank"
            rel="noopener"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {t("openWallet")}
          </a>
        </HandStep>
        <HandStep number={4} text={t("handBack")} />
      </ol>
      <Notice tone="care">
        <b>{t("memoTitle")}</b> {t("memoBody")}
      </Notice>
    </>
  );
}

function HandStep({
  number,
  text,
  children,
}: {
  number: number;
  text: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2.5">
      <p className="flex gap-2.5 font-semibold">
        <span aria-hidden>{number}.</span>
        <span className="min-w-0">{text}</span>
      </p>
      {children}
    </li>
  );
}

function ByHand({
  intent,
  checking,
  onBack,
  onSent,
  onWallet,
  children,
}: {
  intent: IntentView;
  checking: boolean;
  onBack: () => void;
  onSent: () => void;
  onWallet: (() => void) | null;
  /** What to do first, so the payment counts. */
  children: ReactNode;
}) {
  const t = useTranslations("Pay");
  return (
    <Screen
      arrive
      heading
      title={t("byHandTitle")}
      onBack={onBack}
      actions={
        <>
          <Button onClick={onSent} disabled={checking}>
            {t("haveSent")}
          </Button>
          {onWallet && (
            <Button variant="link" size="sm" onClick={onWallet}>
              {t("useWallet")}
            </Button>
          )}
        </>
      }
    >
      <p>{t("byHandIntro")}</p>
      {children}
      <HandSteps intent={intent} amount={intent.amount} />
      <Final>{t("finalCheck")}</Final>
    </Screen>
  );
}

function Owe({
  intent,
  received,
  checking,
  onCheck,
}: {
  intent: IntentView;
  received: string;
  checking: boolean;
  onCheck: () => void;
}) {
  const t = useTranslations("Pay");
  const rest = fromStroops(toStroops(intent.amount) - toStroops(received));
  const name = intent.seller.username;
  return (
    <Screen
      arrive
      title={t("oweTitle")}
      actions={
        <Button onClick={onCheck} disabled={checking}>
          {t("haveSent")}
        </Button>
      }
    >
      <h1 className="text-3xl">{t("owe", { name, received, asked: intent.amount })}</h1>
      <ProgressLine at={Number(received) / Number(intent.amount)} />
      <p className="text-lg">{t("oweBody", { rest })}</p>
      <HandSteps intent={intent} amount={rest} />
    </Screen>
  );
}

function Unseen({
  checking,
  onCheck,
  onNotSent,
}: {
  checking: boolean;
  onCheck: () => void;
  onNotSent: () => void;
}) {
  const t = useTranslations("Pay");
  return (
    <Screen
      arrive
      title={t("checking")}
      onBack={onNotSent}
      className="justify-center"
      actions={
        <>
          <Button onClick={onCheck} disabled={checking}>
            {t("checkAgain")}
          </Button>
          <Button variant="link" size="sm" onClick={onNotSent}>
            {t("notLeft")}
          </Button>
        </>
      }
    >
      <LineDrawing shape="wavy" />
      <h1 className="text-3xl">{t("unseen")}</h1>
      <p className="text-lg">{t("unseenBody")}</p>
      <Notice tone="care">
        <b>{t("notTwice")}</b> {t("notTwiceBody")}
      </Notice>
    </Screen>
  );
}

function Sent({ intent, before }: { intent: IntentView; before: IntentView }) {
  const t = useTranslations("Pay");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  const name = intent.seller.username;
  const count = intent.seller.independentCounterparties;
  const mine = intent.trade !== null;
  const joined = mine && count > before.seller.independentCounterparties;
  return (
    <div className="flex flex-1 flex-col">
      <PaidBanner title={t("paid")} sum={t("paidTo", { amount: intent.amount, name })} />
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col">
        <div className="flex flex-1 flex-col gap-3 px-4 py-4">
          <People count={count} problems={intent.seller.problems} fresh={joined} />
          <h2 className="text-3xl">
            {joined ? t("buyerNumber", { number: count }) : trust("people", { count })}
          </h2>
          <p>
            {joined
              ? t("joined", { name })
              : t(intent.trade?.repeat ? "repeat" : "arrived", { name })}
          </p>
          {mine && <Notice>{t("after")}</Notice>}
        </div>
        <Actions>
          <Link href="/" className={buttonVariants()}>
            {common("done")}
          </Link>
          {intent.trade && (
            <Link
              href={`/trades/${intent.trade.id}`}
              className={buttonVariants({ variant: "link", size: "sm" })}
            >
              {t("seeTrade")}
            </Link>
          )}
        </Actions>
      </div>
    </div>
  );
}
