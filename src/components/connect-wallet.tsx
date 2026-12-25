"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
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
      <ul className="border-b">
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

/** The wallet page: connect one, see it, or move to another. */
export function WalletView() {
  const t = useTranslations("Wallet");
  const router = useRouter();
  const { wallet, error, reload, connected } = useWallet();
  const [changing, setChanging] = useState(false);
  if (!wallet) return error ? <Failed error={error} retry={reload} /> : <Loading />;
  if (!wallet.address) return <ConnectWallet status={wallet} onDone={() => router.push("/")} />;
  if (changing) {
    const close = () => setChanging(false);
    return (
      <ConnectWallet
        status={wallet}
        onDone={(address) => {
          connected(address);
          close();
        }}
        onBack={() => {
          void reload();
          close();
        }}
      />
    );
  }
  return (
    <Screen
      title={t("row")}
      className="justify-center"
      actions={
        wallet.open && (
          <Button variant="outline" onClick={() => setChanging(true)}>
            {t("change")}
          </Button>
        )
      }
    >
      <h1 className="text-3xl">{t("connected")}</h1>
      <p className="text-lg">{t("connectedBody")}</p>
      <p className="font-bold break-all">{wallet.address}</p>
    </Screen>
  );
}

/** On the home page, until there is a wallet. */
export function ConnectFirst() {
  const t = useTranslations("Wallet");
  return (
    <Notice className="flex flex-col gap-2.5">
      <p>
        <b className="block text-base">{t("homeTitle")}</b>
        {t("homeBody")}
      </p>
      <Link href="/wallet" className={buttonVariants({ size: "sm", variant: "outline" })}>
        {t("homeButton")}
      </Link>
    </Notice>
  );
}
