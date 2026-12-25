"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { shareText } from "@/lib/client/share";
import { useErrorText } from "@/lib/client/use-error-text";
import { useIntent } from "@/lib/client/use-intent";
import { useWallet } from "@/lib/client/use-wallet";
import { useOnline } from "@/lib/client/use-online";
import type { IntentView } from "@/lib/intents/view";
import type { ListingView, MyListings } from "@/lib/listings/service";
import { fromStroops, isPositiveAmount, toStroops } from "@/lib/money";
import { AmountField, ItemField } from "./amount-fields";
import { ConnectWallet } from "./connect-wallet";
import { useToast } from "./copy-button";
import { Actions, Screen } from "./frame";
import { LineDrawing, ProgressLine } from "./lines";
import { ErrorLine, Notice } from "./notice";
import { PaidBanner } from "./paid-banner";
import { People } from "./people";
import { PiAmount } from "./pi-amount";
import { QrCode } from "./qr-code";
import { Failed, Loading } from "./states";
import { Button, buttonVariants } from "./ui/button";

interface Draft {
  amount: string;
  item: string;
}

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
  const [busy, setBusy] = useState(false);
  const { wallet, connected } = useWallet();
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
    try {
      const made = await api<IntentView>("/api/intents", { method: "POST", json: draft });
      rememberOpen(made.id);
      setIntent(made);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  if (wanted) {
    if (failed) return <Failed error={failed} retry={() => setFailed(null)} />;
    return <Loading />;
  }
  if (!intent && wallet && !wallet.address) {
    return <ConnectWallet status={wallet} onDone={connected} />;
  }
  if (!intent) {
    return (
      <Ask
        draft={draft}
        onDraft={setDraft}
        onAsk={create}
        busy={busy}
        error={error}
        onError={setError}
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
  onError,
}: {
  draft: Draft;
  onDraft: (draft: Draft) => void;
  onAsk: () => void;
  busy: boolean;
  error: string | null;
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
        <AmountField value={draft.amount} onChange={(amount) => change({ amount })} error={error} />
        <div className="flex flex-col gap-2">
          <ItemField value={draft.item} onChange={(item) => change({ item })} />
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
  const { intent, lost } = useIntent(initial);
  const [showAnyway, setShowAnyway] = useState<string | null>(null);

  if (intent.status === "paid") return <Got intent={intent} before={initial} />;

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
  return <Code intent={intent} lost={lost} onBack={onChange} />;
}

function Code({
  intent,
  lost,
  onBack,
}: {
  intent: IntentView;
  /** The last few looks at the server failed. */
  lost: boolean;
  onBack: () => void;
}) {
  const t = useTranslations("Receive");
  const common = useTranslations("Common");
  const online = useOnline() && !lost;
  const router = useRouter();
  const [closing, setClosing] = useState(false);
  const [toast, say] = useToast();
  const url = `${process.env.NEXT_PUBLIC_SITE_URL || window.location.origin}/i/${intent.id}`;
  const stage = online ? (intent.buyer?.stage ?? "waiting") : "cantSee";
  const name = intent.buyer?.name ?? t("aBuyer");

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
          <Button
            variant="outline"
            onClick={() =>
              shareText(t("title"), t("linkText", { amount: intent.amount, url })).then(
                (how) => how === "copied" && say(common("linkCopied")),
                () => say(common("copyFailed")),
              )
            }
          >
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

function Got({ intent, before }: { intent: IntentView; before: IntentView }) {
  const t = useTranslations("Receive");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  const trade = useTranslations("Trade");
  const count = intent.seller.independentCounterparties;
  // Only what really happened to the record since this code went up.
  const joined = count > before.seller.independentCounterparties;
  const name = intent.trade?.buyer ?? common("someone");
  const why = joined
    ? t(count === 1 ? "first" : "joined", { name })
    : intent.trade?.repeat
      ? t("repeat", { name })
      : intent.trade && !intent.trade.counted
        ? trade(intent.trade.buyer === intent.seller.username ? "paidSelf" : "notCounted")
        : t("inWallet");

  return (
    <div className="flex flex-1 flex-col">
      <PaidBanner title={t("paid")} sum={t("paidFrom", { amount: intent.amount, name })} />
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col">
        <div className="flex flex-1 flex-col gap-3 px-4 py-4">
          <People count={count} problems={intent.seller.problems} fresh={joined} />
          <h2 className="text-3xl">{trust("people", { count })}</h2>
          <p className="text-lg break-words">{why}</p>
        </div>
        <Actions>
          <Link href="/share" className={buttonVariants()}>
            {t("shareRecord")}
          </Link>
          <Link href="/" className={buttonVariants({ variant: "link", size: "sm" })}>
            {common("done")}
          </Link>
        </Actions>
      </div>
    </div>
  );
}
