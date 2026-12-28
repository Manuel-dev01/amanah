"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { payAmanah } from "@/lib/client/pay-amanah";
import { usePersona } from "@/lib/client/persona";
import { useErrorText } from "@/lib/client/use-error-text";
import { useWallet } from "@/lib/client/use-wallet";
import { PRICES, type WalletStatus } from "@/lib/payments/terms";
import { PI_NETWORK } from "@/lib/pi/network";
import { insidePiApp } from "@/lib/pi/sdk";
import { Screen } from "./frame";
import { Icon, type IconName } from "./icons";
import { ErrorLine, Notice } from "./notice";
import { Failed, Loading } from "./states";
import { Button, buttonVariants } from "./ui/button";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

function Point({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <li className="flex gap-3 border-t py-3">
      <Icon name={icon} />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/** Asks for the 0.01 Pi, and says plainly what it is for. */
export function ConnectWallet({
  status,
  onDone,
  onBack,
}: {
  status: WalletStatus;
  onDone: (address: string) => void;
  onBack?: () => void;
}) {
  const t = useTranslations("Wallet");
  const common = useTranslations("Common");
  const errorText = useErrorText();
  const persona = usePersona();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState<string | null>(null);
  const amount = String(PRICES.connect_wallet);
  const possible = Boolean(persona) || insidePiApp();

  async function start() {
    setBusy(true);
    setError(null);
    try {
      setConnected((await payAmanah("connect_wallet", t("memo"))).address);
    } catch (failure) {
      console.warn("[wallet]", failure);
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  if (connected) {
    const done = () => onDone(connected);
    return (
      <Screen
        key="done"
        arrive
        title=""
        onBack={done}
        className="justify-center"
        actions={<Button onClick={done}>{t("continue")}</Button>}
      >
        <Icon name="check" className="size-16" />
        <h1 className="text-3xl">{t("connected")}</h1>
        <p className="text-lg">{t("connectedBody")}</p>
        <p className="font-bold break-all">{connected}</p>
      </Screen>
    );
  }
  const changing = status.address !== null;
  return (
    <Screen
      key="ask"
      arrive={onBack !== undefined}
      title=""
      onBack={onBack}
      className="justify-center"
      actions={
        <>
          {error && <ErrorLine>{error}</ErrorLine>}
          {possible && status.open && (
            <Button onClick={start} disabled={busy}>
              {busy ? t("busy") : error ? common("retry") : t("button", { amount })}
            </Button>
          )}
        </>
      }
    >
      <h1 className="text-3xl">{t(changing ? "changeTitle" : "title")}</h1>
      <p className="text-lg">{t(changing ? "changeBody" : "body", { amount })}</p>
      {status.returning && (
        <Notice>
          <b>{t("returnTitle")}</b> {t("returnBody")}
        </Notice>
      )}
      <ul className="border-b">
        <Point icon="star">{t("linkWhy")}</Point>
        <Point icon="check">{t("pointStraight")}</Point>
        <Point icon="message">{t("pointSafe")}</Point>
        <Point icon="warning">
          {PI_NETWORK === "testnet" ? t("pointTest") : t("pointFee", { amount })}
        </Point>
      </ul>
      {PI_NETWORK === "testnet" && possible && status.open && (
        <Notice>
          <b>{t("noTestPi")}</b> {t("noTestPiBody")}
        </Notice>
      )}
      {!status.open && <Notice className="font-semibold">{t("closed")}</Notice>}
      {status.open && !possible && <Notice className="font-semibold">{t("openInPi")}</Notice>}
    </Screen>
  );
}

/**
 * Where a seller's Pi should go. Pasting an address is free and enough to get
 * paid. Linking a wallet also shows that it's theirs.
 */
export function AddWallet({
  status,
  onDone,
  onBack,
}: {
  status: WalletStatus;
  onDone: (status: WalletStatus) => void;
  onBack?: () => void;
}) {
  const t = useTranslations("Wallet");
  const pay = useTranslations("Pay");
  const errorText = useErrorText();
  const [linking, setLinking] = useState(status.returning);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = String(PRICES.connect_wallet);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await api<WalletStatus>("/api/wallet", { method: "PUT", json: { payout: address } }));
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  if (linking) {
    return (
      <ConnectWallet
        status={status}
        onDone={(linked) => onDone({ ...status, address: linked, payout: null, returning: false })}
        onBack={status.returning ? onBack : () => setLinking(false)}
      />
    );
  }
  return (
    <form onSubmit={save} noValidate className="flex flex-1 flex-col">
      <Screen
        title=""
        arrive={onBack !== undefined}
        onBack={onBack}
        actions={
          <Button type="submit" disabled={busy || !address.trim()}>
            {t("useAddress")}
          </Button>
        }
      >
        <h1 className="text-3xl">{t("whereTitle")}</h1>
        <p className="text-lg">{t("whereBody")}</p>
        <a
          href="https://wallet.pinet.com"
          target="_blank"
          rel="noopener"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {pay("openWallet")}
        </a>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="payout">{t("addressLabel")}</Label>
          <Textarea
            id="payout"
            rows={2}
            maxLength={100}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={address}
            onChange={(event) => {
              setError(null);
              setAddress(event.target.value.replace(/\s/g, ""));
            }}
            aria-invalid={error !== null}
            aria-describedby={error ? "payout-hint payout-error" : "payout-hint"}
            className="min-h-20 text-base font-bold break-all"
          />
          <p id="payout-hint" className="text-soft text-sm">
            {t("addressHint")}
          </p>
          {error && <ErrorLine id="payout-error">{error}</ErrorLine>}
        </div>
        <Notice tone="care">{t("notExchange")}</Notice>
        {status.open && (
          <section className="flex flex-col gap-2.5 border-t pt-4">
            <p>{t("orLink", { amount })}</p>
            <Button variant="outline" size="sm" onClick={() => setLinking(true)}>
              {t("linkTitle")}
            </Button>
          </section>
        )}
      </Screen>
    </form>
  );
}

/** The wallet page: add one, see it, link it, or move to another. */
export function WalletView() {
  const t = useTranslations("Wallet");
  const { wallet, error, reload, setWallet } = useWallet();
  const [view, setView] = useState<"show" | "type" | "link">("show");
  if (!wallet) return error ? <Failed error={error} retry={reload} /> : <Loading />;
  const { address, payout } = wallet;
  const show = () => setView("show");
  if ((!address && !payout) || view === "type") {
    return (
      <AddWallet
        key={view}
        status={wallet}
        onDone={(next) => {
          setWallet(next);
          show();
        }}
        onBack={payout ? show : undefined}
      />
    );
  }
  if (view === "link") {
    return (
      <ConnectWallet
        status={wallet}
        onDone={(linked) => {
          setWallet({ ...wallet, address: linked, payout: null });
          show();
        }}
        onBack={() => {
          void reload();
          show();
        }}
      />
    );
  }
  return (
    <Screen
      title={t("row")}
      className="justify-center"
      actions={
        <>
          {!address && wallet.open && (
            <Button onClick={() => setView("link")}>
              {t("linkButton", { amount: String(PRICES.connect_wallet) })}
            </Button>
          )}
          {address
            ? wallet.open && (
                <Button variant="outline" onClick={() => setView("link")}>
                  {t("change")}
                </Button>
              )
            : payout && (
                <Button variant="outline" onClick={() => setView("type")}>
                  {t("changeAddress")}
                </Button>
              )}
        </>
      }
    >
      <h1 className="text-3xl">{t(address ? "connected" : "payoutTitle")}</h1>
      <p className="text-lg">
        {t(address ? "connectedBody" : "payoutBody")}
        {!address && wallet.open && ` ${t("payoutLink")}`}
      </p>
      <p className="font-bold break-all">{address ?? payout}</p>
    </Screen>
  );
}

/** Wherever someone sells, until buyers know where to send the Pi. */
export function AddWalletFirst({ returning = false }: { returning?: boolean }) {
  const t = useTranslations("Wallet");
  return (
    <Notice className="flex flex-col gap-2.5">
      <p>
        <b className="block text-base">{t(returning ? "returnTitle" : "homeTitle")}</b>
        {t(returning ? "returnBody" : "homeBody")}
      </p>
      <Link href="/wallet" className={buttonVariants({ size: "sm", variant: "outline" })}>
        {t("homeButton")}
      </Link>
    </Notice>
  );
}
