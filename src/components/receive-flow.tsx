"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { publicOrigin, shareText } from "@/lib/client/share";
import { useErrorText } from "@/lib/client/use-error-text";
import { useGrew } from "@/lib/client/use-grew";
import { useIntent } from "@/lib/client/use-intent";
import { useWallet } from "@/lib/client/use-wallet";
import { useOnline } from "@/lib/client/use-online";
import type { IntentView } from "@/lib/intents/view";
import type { ListingView, MyListings } from "@/lib/listings/service";
import { fromStroops, isPositiveAmount, toStroops } from "@/lib/money";
import { AmountField, ItemField } from "./amount-fields";
import { AddWallet } from "./connect-wallet";
import { useToast } from "./copy-button";
import { AskBuyer } from "./ask-buyer";
import { Actions, Screen } from "./frame";
import { LineDrawing, ProgressLine } from "./lines";
import { ErrorLine, Notice } from "./notice";
import { PaidBanner } from "./paid-banner";
import { People } from "./people";
import { PiAmount } from "./pi-amount";
import { QrCode } from "./qr-code";
import { Facts } from "./record";
import { Failed, Loading } from "./states";
import { LEFT_OUT } from "./trade-view";
import { Button, buttonVariants } from "./ui/button";

interface Draft {
  amount: string;
  item: string;
}

/** More than the hour that a code on the screen gets. */
const LINK_NOTE_MS = 2 * 60 * 60_000;

/** Kept in the address, so a reload or a visit from the home page finds it again. */
function rememberOpen(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("id", id);
  else url.searchParams.delete("id");
  window.history.replaceState(window.history.state, "", url);
}

export function ReceiveFlow() {
  const errorText = useErrorText();
  const [draft, setDraft] = useState<Draft>({ amount: "", item: "" });
  const [intent, setIntent] = useState<IntentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wrongItem, setWrongItem] = useState(false);
  const [busy, setBusy] = useState(false);
  const { wallet, setWallet } = useWallet();
  // Not from `window`, which still has the old address while this page opens.
  const asked = useSearchParams().get("id");
  const [wanted, setWanted] = useState(asked);
  const [failed, setFailed] = useState<unknown>(null);
  useEffect(() => {
    if (!wanted || failed) return;
    const controller = new AbortController();
    api<IntentView>(`/api/intents/${encodeURIComponent(wanted)}`, {
      signal: controller.signal,
    }).then(
      (found) => {
        setDraft({ amount: found.amount, item: found.item ?? "" });
        setIntent(found);
        setWanted(null);
      },
      (failure) => {
        if (controller.signal.aborted) return;
        // Not there any more: start a new one instead.
        if (failure instanceof ApiFailure && failure.status === 404) {
          rememberOpen(null);
          setWanted(null);
        } else setFailed(failure);
      },
    );
    return () => controller.abort();
  }, [wanted, failed]);
  const leave = () => {
    rememberOpen(null);
    setIntent(null);
  };

  async function create() {
    setBusy(true);
    setError(null);
    setWrongItem(false);
    try {
      const made = await api<IntentView>("/api/intents", { method: "POST", json: draft });
      rememberOpen(made.id);
      setIntent(made);
    } catch (failure) {
      setWrongItem(failure instanceof ApiFailure && failure.reason === "item_banned");
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  if (wanted) {
    if (failed) return <Failed error={failed} retry={() => setFailed(null)} />;
    return <Loading />;
  }
  if (!intent && wallet && !wallet.address && !wallet.payout) {
    return <AddWallet status={wallet} onDone={setWallet} />;
  }
  if (!intent) {
    return (
      <Ask
        draft={draft}
        onDraft={setDraft}
        onAsk={create}
        busy={busy}
        error={error}
        wrongItem={wrongItem}
        onError={(text) => {
          setWrongItem(false);
          setError(text);
        }}
      />
    );
  }
  return (
    <ShowCode
      key={intent.id}
      initial={intent}
      onChange={leave}
      onAgain={create}
      busy={busy}
      error={error}
    />
  );
}

function Ask({
  draft,
  onDraft,
  onAsk,
  busy,
  error,
  wrongItem,
  onError,
}: {
  draft: Draft;
  onDraft: (draft: Draft) => void;
  onAsk: () => void;
  busy: boolean;
  error: string | null;
  /** What they typed is the problem, not the amount. */
  wrongItem: boolean;
  onError: (text: string | null) => void;
}) {
  const t = useTranslations("Receive");
  const common = useTranslations("Common");
  const [things, setThings] = useState<ListingView[]>([]);
  useEffect(() => {
    // Only a shortcut. Typing the amount works without it.
    api<MyListings>("/api/listings").then(
      (mine) => setThings(mine.items.slice(0, 5)),
      () => {},
    );
  }, []);

  const valid = isPositiveAmount(draft.amount);
  const change = (next: Partial<Draft>) => {
    onError(null);
    onDraft({ ...draft, ...next });
  };
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.amount.trim()) return onError(t("amountFirst"));
    if (!valid) return onError(t("invalidAmount"));
    onAsk();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col">
      <Screen
        title={t("title")}
        heading
        actions={
          <Button type="submit" disabled={busy}>
            {valid ? t("ask", { amount: draft.amount }) : t("askEmpty")}
          </Button>
        }
      >
        <AmountField
          value={draft.amount}
          onChange={(amount) => change({ amount })}
          error={wrongItem ? null : error}
        />
        <div className="flex flex-col gap-2">
          <ItemField
            value={draft.item}
            onChange={(item) => change({ item })}
            error={wrongItem ? error : null}
          />
          {things.length > 0 && <p className="text-soft text-sm">{t("pick")}</p>}
          {things.map((thing) => {
            const picked = draft.item === thing.title && draft.amount === thing.price;
            return (
              <button
                key={thing.id}
                type="button"
                aria-pressed={picked}
                onClick={() => change({ item: thing.title, amount: thing.price })}
                className={cn(
                  "border-line flex min-h-13 items-center justify-between gap-3 rounded-lg border-2 px-3.5 py-1.5 text-left text-sm font-semibold",
                  picked && "bg-sky",
                )}
              >
                <span className="min-w-0 break-words">{thing.title}</span>
                <span className="shrink-0">{common("pi", { amount: thing.price })}</span>
              </button>
            );
          })}
        </div>
        <p className="text-soft text-sm">{t("seesRecord")}</p>
      </Screen>
    </form>
  );
}

function ShowCode({
  initial,
  onChange,
  onAgain,
  busy,
  error,
}: {
  initial: IntentView;
  onChange: () => void;
  onAgain: () => void;
  busy: boolean;
  error: string | null;
}) {
  const t = useTranslations("Receive");
  const common = useTranslations("Common");
  const { intent, lost, check } = useIntent(initial, { answer: true });
  const [showAnyway, setShowAnyway] = useState<string | null>(null);

  if (intent.status === "paid") return <Got intent={intent} />;

  if (intent.offered) return <Offer intent={intent} offered={intent.offered} onDone={check} />;

  const received = intent.underpaidAmount;
  const open = intent.status === "open";
  // After its time the buyer can still send the rest, so no new code for it all.
  if (received && (showAnyway !== received || !open)) {
    return (
      <Short
        intent={intent}
        received={received}
        onShow={open ? () => setShowAnyway(received) : null}
      />
    );
  }
  if (!open) {
    return (
      <Screen
        arrive
        title={t("title")}
        onBack={onChange}
        actions={
          <>
            {error && <ErrorLine>{error}</ErrorLine>}
            <Button onClick={onAgain} disabled={busy}>
              {t("makeAgain")}
            </Button>
            <Button variant="link" size="sm" onClick={onChange}>
              {t("change")}
            </Button>
          </>
        }
        className="justify-center"
      >
        <LineDrawing shape="broken" />
        <h1 className="text-3xl">{t("expired")}</h1>
        <p className="text-lg">{t("expiredBody")}</p>
        <p className="border-t pt-3 break-words">
          <b>{common("pi", { amount: intent.amount })}</b>
          {intent.item && `, ${intent.item}`}
        </p>
      </Screen>
    );
  }
  return <Code intent={intent} lost={lost} onBack={onChange} onKept={check} />;
}

function Code({
  intent,
  lost,
  onBack,
  onKept,
}: {
  intent: IntentView;
  /** The last few looks at the server failed. */
  lost: boolean;
  onBack: () => void;
  /** The request now lasts longer. */
  onKept: () => Promise<unknown>;
}) {
  const t = useTranslations("Receive");
  const common = useTranslations("Common");
  const format = useFormatter();
  const online = useOnline() && !lost;
  const router = useRouter();
  const [closing, setClosing] = useState(false);
  const [toast, say] = useToast();
  const url = `${publicOrigin()}/i/${intent.id}`;
  const stage = online ? (intent.buyer?.stage ?? "waiting") : "cantSee";
  const name = intent.buyer?.name ?? t("aBuyer");

  /** Read once per change: a clock that ticks here would help nobody. */
  const until = new Date(intent.expiresAt);
  const [soon] = useState(() => Date.now() + LINK_NOTE_MS);
  const lasts = until.getTime() > soon;

  function sendLink() {
    // Both at once: the share sheet only opens right after a tap.
    const kept = api(`/api/intents/${intent.id}`, { method: "PATCH" });
    shareText(t("title"), t("linkText", { amount: intent.amount, url })).then(
      (how) => how === "copied" && say(common("linkCopied")),
      () => say(common("copyFailed")),
    );
    kept.then(onKept).catch((failure) => {
      console.warn("[receive]", failure);
      say(t("linkHour"));
    });
  }

  /** Closes it for new buyers. A payment already on its way still arrives. */
  async function cancel() {
    setClosing(true);
    try {
      await api(`/api/intents/${intent.id}`, { method: "DELETE" });
    } catch (failure) {
      // It just runs out after an hour then.
      console.warn("[receive]", failure);
    }
    router.push("/");
  }

  return (
    <Screen
      arrive
      heading
      title={t("show")}
      onBack={onBack}
      actions={
        <div className="pair">
          <Button variant="outline" onClick={sendLink}>
            {t("sendLink")}
          </Button>
          <Button variant="link" onClick={cancel} disabled={closing}>
            {t("cancel")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <PiAmount amount={intent.amount} />
        {intent.item && <p className="min-w-0 text-sm break-words">{intent.item}</p>}
      </div>
      <QrCode value={url} label={t("qrAlt", { amount: intent.amount })} />
      <div className="text-center">
        <p className="text-sm">{t("orType")}</p>
        <p className="display text-4xl">{intent.memo}</p>
      </div>
      <div className="flex flex-col gap-1">
        <ProgressLine at={{ waiting: 0.1, cantSee: 0.1, seen: 0.5, paying: 0.85 }[stage]} />
        <p role="status" className="text-lg font-bold break-words">
          {t(stage, { name })}
        </p>
      </div>
      {lasts && (
        <Notice>
          <b>
            {t("linkUntil", {
              when: format.dateTime(until, {
                weekday: "long",
                day: "numeric",
                month: "long",
                hour: "numeric",
                minute: "2-digit",
              }),
            })}
          </b>{" "}
          {t("linkOne")}
        </Notice>
      )}
      {online ? (
        <p className="text-sm">{t("handOver")}</p>
      ) : (
        <Notice tone="care" className="font-semibold">
          {t("offline")}
        </Notice>
      )}
      {toast}
    </Screen>
  );
}

/** A payment fits, but only the buyer's word says that it's theirs. */
function Offer({
  intent,
  offered,
  onDone,
}: {
  intent: IntentView;
  offered: NonNullable<IntentView["offered"]>;
  onDone: () => Promise<unknown>;
}) {
  const t = useTranslations("Receive");
  const format = useFormatter();
  const errorText = useErrorText();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = offered.buyer ?? t("aBuyer");
  async function answer(theirs: boolean) {
    setBusy(true);
    setError(null);
    try {
      const json = { txHash: offered.txHash, theirs };
      await api(`/api/intents/${intent.id}/offer`, { method: "PUT", json });
    } catch (failure) {
      setError(errorText(failure));
    }
    await onDone().catch((failure) => console.warn("[receive]", failure));
    setBusy(false);
  }
  return (
    <Screen
      arrive
      title={t("title")}
      onBack={() => router.push("/")}
      actions={
        <>
          {error && <ErrorLine>{error}</ErrorLine>}
          <Button onClick={() => answer(true)} disabled={busy}>
            {t("offerYes", { name })}
          </Button>
          <Button variant="outline" onClick={() => answer(false)} disabled={busy}>
            {t("offerNo")}
          </Button>
        </>
      }
    >
      <h1 className="text-3xl break-words">{t("offerTitle", { name })}</h1>
      <PiAmount amount={intent.amount} />
      <Facts
        rows={[
          intent.item !== null && [t("whatFor"), intent.item],
          [
            t("offerWhen"),
            format.dateTime(new Date(offered.at), { dateStyle: "long", timeStyle: "short" }),
          ],
          [
            t("offerFrom"),
            <span key="from" className="text-xs break-all">
              {offered.from}
            </span>,
          ],
        ]}
      />
      <p className="text-lg">{t("offerBody", { name })}</p>
      <Notice tone="care">{t("offerCheck", { name })}</Notice>
    </Screen>
  );
}

function Short({
  intent,
  received,
  onShow,
}: {
  intent: IntentView;
  received: string;
  /** Null once the request has run out. */
  onShow: (() => void) | null;
}) {
  const t = useTranslations("Receive");
  const common = useTranslations("Common");
  const router = useRouter();
  const rest = fromStroops(toStroops(intent.amount) - toStroops(received));
  return (
    <Screen
      arrive
      title={t("shortTitle")}
      onBack={onShow ?? (() => router.push("/"))}
      actions={
        <>
          {onShow && <Button onClick={onShow}>{t("showAgain")}</Button>}
          <Link
            href="/"
            className={buttonVariants(onShow ? { variant: "link", size: "sm" } : undefined)}
          >
            {common("toHome")}
          </Link>
        </>
      }
      className="justify-center"
    >
      <h1 className="text-3xl">{t("short", { received, asked: intent.amount })}</h1>
      <ProgressLine at={Number(received) / Number(intent.amount)} />
      <p className="text-lg">
        <b>{t("owes", { rest })}</b> {t("owesHow")}
      </p>
      {!onShow && <Notice tone="care">{t("shortExpired")}</Notice>}
      <Notice>{t("keepGoods", { received })}</Notice>
    </Screen>
  );
}

function Got({ intent }: { intent: IntentView }) {
  const t = useTranslations("Receive");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  const words = useTranslations("Trade");
  const { seller, trade } = intent;
  const count = seller.independentCounterparties;
  const joined = useGrew(count);
  const name = trade?.buyer ?? common("someone");
  // The record grows once the buyer says it arrived, so nothing joins it yet.
  const counts = trade?.counted && !seller.team;
  const said = counts ? trade.buyerSaid : null;
  const why = counts
    ? said === "good"
      ? trade.leftOut
        ? words(LEFT_OUT[trade.leftOut])
        : t("joined", { name })
      : said === "problem"
        ? words("answerTitle", { name })
        : t("waitWord", { name })
    : seller.team
      ? words("teamSale")
      : words(trade?.buyer === seller.username ? "paidSelf" : "notCounted");

  return (
    <div className="flex flex-1 flex-col">
      <PaidBanner
        title={said === "good" ? words("arrived") : t("paid")}
        sum={t("paidFrom", { amount: intent.amount, name })}
      />
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col">
        <div className="flex flex-1 flex-col gap-3 px-4 py-4">
          <p className="text-lg font-semibold">{t("inWallet")}</p>
          <People count={count} problems={seller.problems} fresh={joined} />
          <h2 className="text-2xl">
            {seller.settledTrades > 0 ? trust("people", { count }) : trust("newTitle")}
          </h2>
          <p role="status" className="text-lg break-words">
            {why}
          </p>
          {counts && trade.repeat && <p>{t("repeat", { name })}</p>}
        </div>
        <Actions>
          <Link href="/" className={buttonVariants()}>
            {common("done")}
          </Link>
          {counts && !said && <AskBuyer code={trade.shortCode} name={name} variant="link" />}
          {trade && said && (
            <Link
              href={`/trades/${trade.id}`}
              className={buttonVariants({ variant: "link", size: "sm" })}
            >
              {words("title")}
            </Link>
          )}
        </Actions>
      </div>
    </div>
  );
}
