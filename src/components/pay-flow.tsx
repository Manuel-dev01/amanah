"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { askLater, putOff } from "@/lib/client/later";
import { payPerson, type PayStep } from "@/lib/client/pay-person";
import { getPersona } from "@/lib/client/persona";
import { signIn } from "@/lib/client/pi-sign-in";
import { getSession, useViewer } from "@/lib/client/session";
import { publicOrigin } from "@/lib/client/share";
import { useGrew } from "@/lib/client/use-grew";
import { useErrorText } from "@/lib/client/use-error-text";
import { useBuyerStage, useIntent } from "@/lib/client/use-intent";
import type { IntentView } from "@/lib/intents/view";
import { fromStroops, toStroops } from "@/lib/money";
import { PI_NETWORK } from "@/lib/pi/network";
import { insidePiApp } from "@/lib/pi/sdk";
import { walletLink } from "@/lib/pi/wallet-link";
import { biggerThanAny } from "@/lib/trust/sizes";
import type { WalletStatus } from "@/lib/payments/terms";
import { ConnectWallet } from "./connect-wallet";
import { CopyButton } from "./copy-button";
import { Actions, Screen } from "./frame";
import { Icon } from "./icons";
import { BusyLine, LineDrawing, ProgressLine } from "./lines";
import { ErrorLine, Notice } from "./notice";
import { PaidBanner } from "./paid-banner";
import { People } from "./people";
import { PiAmount } from "./pi-amount";
import { PiBrowserSteps } from "./pi-browser-steps";
import { PersonHead, ProblemDetails, Record } from "./record";
import { SignInFirst } from "./sign-in-gate";
import { LEFT_OUT } from "./trade-view";
import { Button, buttonVariants } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

/**
 * Signing inside Amanah, without opening Pi Wallet. Off: Pi allows it only for
 * its own apps (spike S1, 2026-12-25). Switch it on if Pi allows it for us.
 */
const WALLET_PAY = process.env.NEXT_PUBLIC_PAY_PATH_A === "1";

/** "filled" is Pi Wallet opened with the payment filled in. */
type View = "review" | "problem" | "filled" | "wallet" | "hand" | "unseen";

export function PayFlow({ initial }: { initial: IntentView }) {
  const t = useTranslations("Pay");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  const { intent, check } = useIntent(initial);
  const [view, setView] = useState<View>("review");
  /** Set once they leave the first screen, so coming back starts at its top. */
  const [moved, setMoved] = useState(false);
  const go = (next: View) => {
    setMoved(true);
    setView(next);
  };
  const [checking, setChecking] = useState(false);
  /** What had arrived when the buyer last said they'd sent something. */
  const [hadArrived, setHadArrived] = useState<string | null>(null);
  const viewer = useViewer();
  const { seller } = intent;
  const isBuyer = viewer !== seller.username;
  /** Set while the buyer connects a wallet first, and what they do after it. */
  const [connecting, setConnecting] = useState<{ status: WalletStatus; next: View } | null>(null);
  const [sent, setSent] = useState(false);
  /** After the seller's "not theirs", the buyer says that nothing left their wallet. */
  const [notPaid, setNotPaid] = useState(false);
  /** They chose to pay without signing in, knowing what they lose. */
  const [unsigned, setUnsigned] = useState(false);
  /** How far the button got. From "sending" on, the Pi may have left. */
  const [step, setStep] = useState<PayStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errorText = useErrorText();
  const locale = useLocale();

  const reading = view === "review" || view === "problem";
  const waiting = intent.status !== "paid" && isBuyer && viewer !== undefined && !intent.taken;
  useBuyerStage(intent.id, waiting ? (reading ? "seen" : "paying") : null);

  // Once more of it arrives that is news, and the amount still owed takes over.
  const unseen = view === "unseen" && intent.underpaidAmount === hadArrived;
  async function lookNow() {
    if (!unseen) setHadArrived(intent.underpaidAmount);
    go("unseen");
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
  const outside = viewer !== undefined && getPersona() === null && !insidePiApp();
  // The link can't carry a memo, so without an exact amount it is done by hand.
  const filledLink =
    viewer !== undefined && !outside && intent.payAmount
      ? walletLink({ address: intent.sellerWallet, amount: intent.payAmount })
      : null;
  /** One button for all of it: signing in, connecting a wallet, then paying. */
  async function payWithWallet() {
    setError(null);
    setSent(false);
    setStep(null);
    go("wallet");
    try {
      if (!getPersona() && !getSession()) await signIn(locale);
      const status = await api<WalletStatus>("/api/wallet");
      if (!status.address) {
        go("review");
        setConnecting({ status, next: "wallet" });
        return;
      }
      if ((await payPerson(intent.id, setStep)) === "unknown") return void lookNow();
      setSent(true);
      await check().catch(() => {}); // It keeps looking by itself anyway.
    } catch (failure) {
      console.warn("[pay]", failure);
      setError(errorText(failure));
    }
  }

  if (intent.status === "paid") return <Sent intent={intent} check={check} />;
  if (viewer === seller.username) return <Own intent={intent} />;
  if (intent.offered || (intent.offerRefused && !notPaid)) {
    const refused = !intent.offered;
    return (
      <Screen
        key="offered"
        arrive
        title={t("checking")}
        className="justify-center"
        actions={
          <>
            <Button onClick={lookNow} disabled={checking}>
              {t("checkAgain")}
            </Button>
            {refused && (
              <Button
                variant="link"
                size="sm"
                onClick={() => {
                  setNotPaid(true);
                  go("review");
                }}
              >
                {t("notLeft")}
              </Button>
            )}
          </>
        }
      >
        <LineDrawing shape={refused ? "broken" : "wavy"} />
        <div role="status" className="flex flex-col gap-3">
          <h1 className="text-3xl break-words">
            {t(refused ? "refusedTitle" : "offeredTitle", { name: seller.username })}
          </h1>
          <p className="text-lg">
            {t(refused ? "refusedBody" : "offeredBody", { name: seller.username })}
          </p>
        </div>
        {refused && <WhichWallet id={intent.id} onNamed={lookNow} />}
      </Screen>
    );
  }
  if (unseen) {
    return (
      <Unseen
        id={intent.id}
        signedIn={Boolean(viewer)}
        checking={checking}
        onCheck={lookNow}
        onNotSent={() => go("review")}
      />
    );
  }
  if (intent.underpaidAmount) {
    return (
      <Owe
        intent={intent}
        received={intent.underpaidAmount}
        checking={checking}
        outside={outside}
        onCheck={lookNow}
      />
    );
  }
  if (intent.status !== "open") {
    return (
      <Screen
        key="expired"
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
  if (intent.taken) return <Taken name={seller.username} />;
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
        key="problem"
        arrive
        title={trust("aboutProblem")}
        onBack={() => go("review")}
        actions={<Button onClick={() => go("review")}>{trust("backToSeller")}</Button>}
      >
        <ProblemDetails trust={seller} />
      </Screen>
    );
  }
  if (view === "wallet") {
    const gone = sent || step === "sending";
    const byHand = (
      <Button variant="link" size="sm" onClick={() => go("hand")}>
        {t("byHand")}
      </Button>
    );
    return (
      <Screen
        key={error ? "failed" : "wallet"}
        arrive
        title={t(error ? "title" : "waitTitle")}
        // Once it may have left, going back must not offer to pay again.
        onBack={gone && !error ? lookNow : () => go("review")}
        className="justify-center"
        actions={
          error ? (
            <>
              <Button onClick={payWithWallet}>{common("retry")}</Button>
              {byHand}
            </>
          ) : gone ? (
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
              <h1 className="text-3xl">
                {t(sent ? "sentHeading" : gone ? "sendingHeading" : "approveHeading")}
              </h1>
              <p className="text-lg">
                {sent
                  ? t("sentBody")
                  : gone
                    ? t("sendingBody")
                    : t("approveBody", { amount: intent.amount, name: seller.username })}
              </p>
            </div>
            {!gone && <Notice>{t("approveSlow")}</Notice>}
          </>
        )}
      </Screen>
    );
  }
  // Without a name on the payment nobody can say afterwards that it arrived.
  if ((view === "filled" || view === "hand") && viewer === null && !outside && !unsigned) {
    return (
      <SignInFirst
        name={seller.username}
        onBack={() => go("review")}
        onSkip={() => setUnsigned(true)}
      />
    );
  }
  if (view === "filled" && filledLink && intent.payAmount) {
    return (
      <Filled
        name={seller.username}
        amount={intent.payAmount}
        address={intent.sellerWallet}
        link={filledLink}
        checking={checking}
        onBack={() => go("review")}
        onSent={lookNow}
        onHand={() => go("hand")}
      />
    );
  }
  if (view === "hand") {
    return (
      <ByHand
        intent={intent}
        checking={checking}
        outside={outside}
        onBack={() => go("review")}
        onSent={lookNow}
        onWallet={canUseWallet ? payWithWallet : filledLink ? () => go("filled") : null}
      />
    );
  }

  return (
    <Screen key="review" arrive={moved} title={t("isThis")} className="gap-2.5" actions={null}>
      <PersonHead trust={seller} />
      <Record trust={seller} onProblem={() => go("problem")} />
      {!seller.walletLinked && (
        <Notice tone="care">{t("typedAddress", { name: seller.username })}</Notice>
      )}
      {seller.sizes && biggerThanAny(intent.amount, seller.sizes) && (
        <Notice tone="care">
          <b>{t("biggerTitle")}</b>{" "}
          {t("biggerBody", { name: seller.username, most: seller.sizes.largest.to! })}
        </Notice>
      )}
      {/* Not fixed to the bottom: it's tall, and would cover the record it is about. */}
      <Actions className="border-line static -mx-4 mt-auto -mb-4 border-t-2 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <span className="min-w-0 text-sm break-words">{intent.item}</span>
          <PiAmount amount={intent.amount} />
        </div>
        {intent.payAmount && (
          <p className="text-sm">
            {t("extra", { amount: intent.payAmount, name: seller.username })}
          </p>
        )}
        <Link
          href={`/shield?with=${encodeURIComponent(seller.username)}`}
          className="flex min-h-12 items-center gap-2.5 border-y text-sm font-semibold"
        >
          <Icon name="message" />
          <span className="flex-1">{t("check")}</span>
          <Icon name="next" className="size-5" />
        </Link>
        <Final>{t("finalWho")}</Final>
        {filledLink && viewer && !canUseWallet ? (
          <a
            href={filledLink}
            target="_blank"
            rel="noopener"
            onClick={() => go("filled")}
            className={buttonVariants()}
          >
            {t("payAmount", { amount: intent.amount })}
          </a>
        ) : (
          // Signed out, the next screen asks them to sign in before they pay.
          <Button onClick={canUseWallet ? payWithWallet : () => go(filledLink ? "filled" : "hand")}>
            {t("payAmount", { amount: intent.amount })}
          </Button>
        )}
        {(canUseWallet || filledLink) && (
          <Button variant="link" size="sm" onClick={() => go("hand")}>
            {t("byHand")}
          </Button>
        )}
      </Actions>
    </Screen>
  );
}

/** Pi Wallet has the address and amount already, so there is nothing to copy. */
function Filled({
  name,
  amount,
  address,
  link,
  checking,
  onBack,
  onSent,
  onHand,
}: {
  name: string;
  amount: string;
  address: string;
  link: string;
  checking: boolean;
  onBack: () => void;
  onSent: () => void;
  onHand: () => void;
}) {
  const t = useTranslations("Pay");
  return (
    <Screen
      arrive
      title={t("title")}
      onBack={onBack}
      actions={
        <>
          <a href={link} target="_blank" rel="noopener" className={buttonVariants()}>
            {t("openWallet")}
          </a>
          <Button variant="outline" onClick={onSent} disabled={checking}>
            {t("haveSent")}
          </Button>
          <Button variant="link" size="sm" onClick={onHand}>
            {t("byHand")}
          </Button>
        </>
      }
    >
      <h1 className="text-3xl">{t("filledHeading")}</h1>
      <p className="text-lg">{t("filledBody", { name, amount })}</p>
      <p>{t("filledExtra", { name })}</p>
      <Notice>
        <b>{t("filledAsks")}</b> {t("filledSafe", { end: address.slice(-6), name })}
      </Notice>
      {PI_NETWORK === "testnet" && (
        <Notice tone="care">
          <b>{t("testTitle")}</b> {t("filledTest")}
        </Notice>
      )}
      <p>{t("handBack")}</p>
    </Screen>
  );
}

/** A seller who opens their own link. Paying themselves would only cost a fee. */
function Own({ intent }: { intent: IntentView }) {
  const t = useTranslations("Pay");
  return (
    <Screen
      arrive
      title={t("title")}
      className="justify-center"
      actions={
        <Link href={`/receive?id=${intent.id}`} className={buttonVariants()}>
          {t("ownShow")}
        </Link>
      }
    >
      <LineDrawing shape="flat" />
      <h1 className="text-3xl">{t("ownTitle")}</h1>
      <p className="text-lg">{t("ownBody")}</p>
    </Screen>
  );
}

/** Someone else took this on. Paying it too would be a second payment. */
function Taken({ name }: { name: string }) {
  const t = useTranslations("Pay");
  return (
    <Screen
      arrive
      title={t("title")}
      className="justify-center"
      actions={
        <Link href="/scan" className={buttonVariants()}>
          {t("scanAgain")}
        </Link>
      }
    >
      <LineDrawing shape="broken" />
      <h1 className="text-3xl">{t("takenTitle")}</h1>
      <p className="text-lg">{t("takenBody", { name })}</p>
    </Screen>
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
function HandSteps({
  intent,
  amount,
  needsMemo,
  outside,
}: {
  intent: IntentView;
  amount: string;
  /** False when the amount itself says which request this pays. */
  needsMemo: boolean;
  /** Not in Pi Browser, where Pi Wallet's page doesn't open. */
  outside: boolean;
}) {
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
        <HandStep number={2} text={needsMemo ? t("handDetails") : t("handExact", { name })}>
          <CopyStep label={t("stepAmount")} value={`${amount} Pi`} />
          {needsMemo && <CopyStep label={t("stepMemo")} value={intent.memo} />}
        </HandStep>
        <HandStep number={3} text={t(outside ? "handOpenOutside" : "handOpen")}>
          {!outside && (
            <a
              href={walletLink({ address: intent.sellerWallet, amount })}
              target="_blank"
              rel="noopener"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {t("openWallet")}
            </a>
          )}
        </HandStep>
        <HandStep number={4} text={t("handBack")} />
      </ol>
      {needsMemo ? (
        <Notice tone="care">
          <b>{t("memoTitle")}</b> {t("memoBody")}
        </Notice>
      ) : (
        <details className="border-y">
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">
            {t("memoInstead")}
          </summary>
          <div className="flex flex-col gap-2.5 pb-3.5">
            <p>{t("memoInsteadBody", { amount: intent.amount })}</p>
            <CopyStep label={t("stepMemo")} value={intent.memo} />
          </div>
        </details>
      )}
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
  outside,
  onBack,
  onSent,
  onWallet,
}: {
  intent: IntentView;
  checking: boolean;
  outside: boolean;
  onBack: () => void;
  onSent: () => void;
  onWallet: (() => void) | null;
}) {
  const t = useTranslations("Pay");
  return (
    <Screen
      arrive
      heading
      // Without the button there is no other way, so no need to name this one.
      title={onWallet ? t("byHandTitle") : t("payAmount", { amount: intent.amount })}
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
      {outside && (
        <div className="-mx-4">
          <PiBrowserSteps
            title={t("easierInPi")}
            last={t("easierInPi3", { amount: intent.amount })}
            url={`${publicOrigin()}/i/${intent.id}`}
          />
        </div>
      )}
      <p>{t("byHandIntro")}</p>
      {outside && <Notice>{t("countOutside")}</Notice>}
      <HandSteps
        intent={intent}
        amount={intent.payAmount ?? intent.amount}
        needsMemo={!intent.payAmount}
        outside={outside}
      />
      <Final>{t("finalCheck")}</Final>
    </Screen>
  );
}

function Owe({
  intent,
  received,
  checking,
  outside,
  onCheck,
}: {
  intent: IntentView;
  received: string;
  checking: boolean;
  outside: boolean;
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
      <HandSteps intent={intent} amount={rest} needsMemo outside={outside} />
    </Screen>
  );
}

function Unseen({
  id,
  signedIn,
  checking,
  onCheck,
  onNotSent,
}: {
  id: string;
  signedIn: boolean;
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
      {signedIn && <WhichWallet id={id} onNamed={onCheck} />}
    </Screen>
  );
}

/** For payments sent without the exact amount or the memo. */
function WhichWallet({ id, onNamed }: { id: string; onNamed: () => void }) {
  const t = useTranslations("Pay");
  const errorText = useErrorText();
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/intents/${id}/payer`, { method: "PUT", json: { address } });
      onNamed();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2.5 border-t pt-4">
      <Label htmlFor="payer">{t("whichWallet")}</Label>
      <p id="payer-hint" className="text-sm">
        {t("whichWalletBody")}
      </p>
      <Input
        id="payer"
        maxLength={100}
        autoComplete="off"
        value={address}
        onChange={(event) => {
          setError(null);
          setAddress(event.target.value.replace(/\s/g, ""));
        }}
        aria-invalid={error !== null}
        aria-describedby="payer-hint"
        className="text-base"
      />
      {error && <ErrorLine>{error}</ErrorLine>}
      <Button type="submit" size="sm" variant="outline" disabled={busy || !address}>
        {t("lookFor")}
      </Button>
    </form>
  );
}

/**
 * Many trades here are face to face, so the buyer can answer on the spot. For
 * everything else the home page asks again later.
 */
function Sent({ intent, check }: { intent: IntentView; check: () => Promise<IntentView> }) {
  const t = useTranslations("Pay");
  const words = useTranslations("Trade");
  const common = useTranslations("Common");
  const errorText = useErrorText();
  const { seller, trade } = intent;
  const name = seller.username;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [later, setLater] = useState(() => trade !== null && putOff().includes(trade.id));
  const [arrived, setArrived] = useState(false);
  const joined = useGrew(seller.independentCounterparties);
  const said = arrived ? "good" : (trade?.buyerSaid ?? null);
  const counts = trade !== null && trade.counted && !seller.team;
  const asking = trade !== null && trade.counted && !said && !later;

  async function haveIt() {
    if (!trade) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/trades/${trade.id}/rating`, { method: "PUT", json: { value: "good" } });
      setArrived(true);
      // Draws them onto the record. The answer is saved even if this fails.
      await check().catch((failure) => console.warn("[paid]", failure));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  const heading = !trade
    ? t("arrived")
    : said === "good"
      ? words("saidArrived")
      : said === "problem"
        ? words("saidProblem")
        : asking
          ? t("haveItTitle")
          : t("waitGoods");
  const body = !trade
    ? t("cantAnswer")
    : seller.team
      ? words("teamSale")
      : !trade.counted
        ? words("notCounted")
        : said === "good"
          ? trade.leftOut
            ? words(LEFT_OUT[trade.leftOut])
            : words(trade.linked ? "joined" : "linkBuyer", { name })
          : said === "problem"
            ? words("onRecordTheirs", { name })
            : asking
              ? t("haveItBody", { name })
              : t("laterBody");
  return (
    <div className="flex flex-1 flex-col">
      <PaidBanner title={t("paid")} sum={t("paidTo", { amount: intent.amount, name })} />
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col">
        <div className="flex flex-1 flex-col gap-3 px-4 py-4">
          <People
            count={seller.independentCounterparties}
            problems={seller.problems}
            fresh={joined}
          />
          <div role="status" className="flex flex-col gap-3">
            <h2 className="text-3xl">{heading}</h2>
            <p className="text-lg break-words">{body}</p>
          </div>
          {error && <ErrorLine>{error}</ErrorLine>}
        </div>
        <Actions>
          {asking ? (
            <>
              <Button onClick={haveIt} disabled={busy}>
                <Icon name="check" />
                {t("haveIt")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  askLater(trade.id);
                  setLater(true);
                }}
              >
                {t("notYet")}
              </Button>
            </>
          ) : (
            <Link href="/" className={buttonVariants()}>
              {common("done")}
            </Link>
          )}
          {trade && (
            <Link
              href={`/trades/${trade.id}`}
              className={buttonVariants({ variant: "link", size: "sm" })}
            >
              {asking && counts ? t("somethingWrong") : t("seeTrade")}
            </Link>
          )}
        </Actions>
      </div>
    </div>
  );
}
