"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { useWallet } from "@/lib/client/connect-wallet";
import { authenticateWithPi } from "@/lib/client/pi-sign-in";
import { useViewer } from "@/lib/client/session";
import { useErrorText } from "@/lib/client/use-error-text";
import { useBuyerStage, useIntent } from "@/lib/client/use-intent";
import type { IntentView } from "@/lib/intents/view";
import { fromStroops, toStroops } from "@/lib/money";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { signedXdrFrom } from "@/lib/pi/signed-xdr";
import type { WalletStatus } from "@/lib/wallet/terms";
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

/** Off until spike S1 shows Pi Wallet signs app-built payments. */
const PATH_A = process.env.NEXT_PUBLIC_PAY_PATH_A === "1";

type View = "review" | "problem" | "wallet" | "hand" | "unseen";

export function PayFlow({ initial }: { initial: IntentView }) {
  const t = useTranslations("Pay");
  const trust = useTranslations("Trust");
  const { intent, check } = useIntent(initial);
  const [view, setView] = useState<View>("review");
  const [checking, setChecking] = useState(false);
  /** What had arrived when the buyer last said they'd sent something. */
  const [hadArrived, setHadArrived] = useState<string | null>(null);
  const wallet = useWalletPayment(intent.id);
  const viewer = useViewer();
  const { seller } = intent;
  const isBuyer = viewer !== seller.username;
  /** The status shown while the buyer connects a wallet first. */
  const [connecting, setConnecting] = useState<WalletStatus | null>(null);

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
  const canUseWallet = PATH_A && viewer !== null && intent.underpaidAmount === null;
  function payWithWallet() {
    setView("wallet");
    void wallet.pay();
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
    const close = () => setConnecting(null);
    return <ConnectWallet status={connecting} onDone={close} onBack={close} />;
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
    return (
      <Screen
        arrive
        title={t("waitTitle")}
        onBack={() => setView("review")}
        className="justify-center"
        actions={
          <>
            <Button variant="outline" onClick={lookNow} disabled={checking}>
              {t("checkNow")}
            </Button>
            <Button variant="link" size="sm" onClick={() => setView("hand")}>
              {t("byHand")}
            </Button>
          </>
        }
      >
        <BusyLine />
        <h1 className="text-3xl">{t("waitHeading")}</h1>
        <p role="status" className="text-lg">
          {t("waitBody", { amount: intent.amount, name: seller.username })}
        </p>
        {wallet.error && <ErrorLine>{wallet.error}</ErrorLine>}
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
      />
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
      <SignInToCount name={seller.username} />
      {viewer && isBuyer && (
        <ConnectToCount key={viewer} name={seller.username} onStart={setConnecting} />
      )}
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
          {t(canUseWallet ? "wallet" : "payAmount", { amount: intent.amount })}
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
      <div className="min-w-0 flex-1">
        <dt className="text-soft text-sm">{label}</dt>
        <dd className={small ? "text-sm font-bold break-all" : "text-xl font-bold break-all"}>
          {value}
        </dd>
      </div>
      <CopyButton text={value.replace(/ Pi$/, "")} label={label} />
    </div>
  );
}

function ByHand({
  intent,
  checking,
  onBack,
  onSent,
  onWallet,
}: {
  intent: IntentView;
  checking: boolean;
  onBack: () => void;
  onSent: () => void;
  onWallet: (() => void) | null;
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
      <dl className="flex flex-col gap-4">
        <CopyStep label={`1. ${t("stepAmount")}`} value={`${intent.amount} Pi`} />
        <CopyStep
          label={`2. ${t("stepAddress", { name: intent.seller.username })}`}
          value={intent.sellerWallet}
          small
        />
        <CopyStep label={`3. ${t("stepMemo")}`} value={intent.memo} />
      </dl>
      <Notice tone="care">
        <b>{t("memoTitle")}</b> {t("memoBody")}
      </Notice>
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
      <dl className="flex flex-col gap-4">
        <CopyStep label={`1. ${t("stepAmount")}`} value={`${rest} Pi`} />
        <CopyStep label={`2. ${t("stepAddress", { name })}`} value={intent.sellerWallet} small />
        <CopyStep label={`3. ${t("stepMemo")}`} value={intent.memo} />
      </dl>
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

/** Path A: we build the payment, the buyer signs it in their own wallet. */
function useWalletPayment(id: string) {
  const errorText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  async function pay() {
    setError(null);
    try {
      if (!insidePiHost()) throw new ApiFailure(0, "pi_browser_required");
      const pi = await piReady();
      await authenticateWithPi();
      const { xdr } = await api<{ xdr: string }>(`/api/intents/${id}/xdr`, { method: "POST" });
      const signed = signedXdrFrom(await pi.Wallet.signTransaction(xdr));
      if (!signed) throw new Error("Pi Wallet returned no signed transaction");
      await pi.Wallet.submitTransaction(signed);
      // Nothing is marked paid here. The chain watcher decides that.
    } catch (failure) {
      console.warn("[pay]", failure);
      setError(errorText(failure));
    }
  }
  return { pay, error };
}
