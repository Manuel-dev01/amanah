"use client";

import { useCallback, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { Link, useRouter } from "@/i18n/navigation";
import { LANGUAGES } from "@/i18n/languages";
import { routing } from "@/i18n/routing";
import type { MySettings } from "@/app/api/me/route";
import { shortAddress, type WalletStatus } from "@/lib/payments/terms";
import { api, ApiFailure } from "@/lib/client/api";
import { rememberLanguage } from "@/lib/client/language";
import { setPersona } from "@/lib/client/persona";
import { signOut } from "@/lib/client/pi-sign-in";
import { setSession, useViewer } from "@/lib/client/session";
import { useErrorText } from "@/lib/client/use-error-text";
import { useRefresh } from "@/lib/client/use-refresh";
import { DevBar } from "./dev-bar";
import { rowClass, Screen, TabScreen, TabTitle } from "./frame";
import { Icon, type IconName } from "./icons";
import { LineDrawing } from "./lines";
import { ErrorLine, Notice } from "./notice";
import { Button, buttonVariants } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

type View = "all" | "language" | "city" | "delete" | "gone";

export function SettingsView() {
  const viewer = useViewer();
  const [view, setView] = useState<View>("all");
  const back = () => setView("all");
  // Outlives the account, so it can't depend on who is signed in.
  if (view === "gone") return <Gone />;
  if (view === "language") return <Language onBack={back} />;
  return <Account key={viewer ?? ""} viewer={viewer ?? null} view={view} onView={setView} />;
}

function Account({
  viewer,
  view,
  onView,
}: {
  viewer: string | null;
  view: View;
  onView: (view: View) => void;
}) {
  const t = useTranslations("Settings");
  const signIn = useTranslations("SignIn");
  const common = useTranslations("Common");
  const walletText = useTranslations("Wallet");
  const pro = useTranslations("Pro");
  const invite = useTranslations("Invite");
  const errorText = useErrorText();
  const locale = useLocale();
  const [settings, setSettings] = useState<MySettings | null>(null);
  const [wallet, setWallet] = useState<WalletStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unread, setUnread] = useState(false);
  const load = useCallback(() => {
    if (!viewer) return;
    api<{ settings: MySettings; wallet: WalletStatus }>("/api/me").then(
      (me) => {
        setUnread(false);
        setSettings(me.settings);
        setWallet(me.wallet);
      },
      (failure) => {
        console.warn("[settings]", failure);
        setUnread(true);
      },
    );
  }, [viewer]);
  useRefresh(load);

  async function save(changes: object) {
    setError(null);
    try {
      setSettings(await api<MySettings>("/api/me", { method: "PATCH", json: changes }));
      return true;
    } catch (failure) {
      setError(errorText(failure));
      return false;
    }
  }
  async function leave() {
    setPersona(null);
    // Signed out on this device either way. An unreached session just expires.
    await signOut().catch((failure) => console.warn("[sign-out]", failure));
  }

  const back = () => {
    setError(null);
    onView("all");
  };
  if (viewer && settings && view === "city") {
    return (
      <City
        city={settings.city}
        error={error}
        onBack={back}
        onSave={async (city) => {
          if (await save({ city })) onView("all");
        }}
      />
    );
  }
  if (viewer && view === "delete") return <Delete onBack={back} onGone={() => onView("gone")} />;

  return (
    <TabScreen header={<TabTitle>{t("title")}</TabTitle>} className="gap-6">
      <div>
        <Row
          icon="globe"
          label={t("language")}
          value={LANGUAGES[locale as keyof typeof LANGUAGES]}
          onClick={() => onView("language")}
        />
        {settings && (
          <Row
            icon="place"
            label={t("city")}
            value={settings.city ?? t("cityNone")}
            onClick={() => onView("city")}
          />
        )}
        {wallet && (
          <RowLink
            icon="wallet"
            label={walletText("row")}
            value={
              wallet.address
                ? shortAddress(wallet.address)
                : wallet.payout
                  ? walletText("notLinked", { address: shortAddress(wallet.payout) })
                  : walletText("notConnected")
            }
            href="/wallet"
          />
        )}
        {viewer && <RowLink icon="star" label={pro("title")} href="/pro" />}
        {viewer && <RowLink icon="invite" label={invite("title")} href="/invite" />}
      </div>
      {unread && !settings && (
        <div className="flex flex-col gap-2.5">
          <ErrorLine>{errorText(null)}</ErrorLine>
          <Button size="sm" variant="outline" onClick={load}>
            {common("retry")}
          </Button>
        </div>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
      {settings && (
        <Switch
          label={t("showRecord")}
          hint={t("showRecordHint")}
          on={settings.recordPublic}
          onChange={(on) => save({ recordPublic: on })}
        />
      )}
      {settings?.notify && (
        <section>
          <h2 className="pb-1.5 text-xl">{t("tellMe")}</h2>
          <Switch
            label={t("tellPaid")}
            on={settings.notify.payments}
            onChange={(on) => save({ notifyPayments: on })}
          />
          <Switch
            label={t("tellProblem")}
            hint={t("tellProblemHint")}
            on={settings.notify.problems}
            onChange={(on) => save({ notifyProblems: on })}
          />
        </section>
      )}
      <div>
        <RowLink icon="list" label={t("firstSteps")} href="/start" />
        {viewer && <Row icon="bin" label={t("delete")} onClick={() => onView("delete")} />}
        {viewer && <Row icon="leave" label={signIn("signOut")} value={viewer} onClick={leave} />}
      </div>
      <ul className="flex flex-wrap gap-x-5 text-sm">
        {(["privacy", "terms", "developers"] as const).map((page) => (
          <li key={page}>
            <Link
              href={`/${page}`}
              className={buttonVariants({ variant: "link", size: "sm", className: "px-0" })}
            >
              {common(page)}
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-soft text-sm">{signIn("independent")}</p>
      <DevBar />
    </TabScreen>
  );
}

interface RowProps {
  icon: IconName;
  label: string;
  value?: string;
}

function RowText({ icon, label, value }: RowProps) {
  return (
    <>
      <Icon name={icon} />
      <span className="flex-1 font-semibold">{label}</span>
      {value && <span className="text-soft min-w-0 text-sm break-words">{value}</span>}
      <Icon name="next" className="size-5" />
    </>
  );
}
const row = rowClass("min-h-15 flex-wrap text-base");

function Row({ onClick, ...props }: RowProps & { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={row}>
      <RowText {...props} />
    </button>
  );
}

function RowLink({ href, ...props }: RowProps & { href: string }) {
  return (
    <Link href={href} className={row}>
      <RowText {...props} />
    </Link>
  );
}

function Switch({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const t = useTranslations("Settings");
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={rowClass("min-h-16 flex-wrap justify-end text-base")}
    >
      <span className="min-w-0 flex-1 basis-40 break-words">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="text-soft block text-sm">{hint}</span>}
      </span>
      <span aria-hidden className="text-sm font-bold">
        {on ? t("on") : t("off")}
      </span>
      <span
        aria-hidden
        className={cn(
          "border-line flex h-8 w-13.5 shrink-0 items-center rounded-full border-3 p-0.5",
          on ? "bg-line justify-end" : "bg-white",
        )}
      >
        <span className={cn("size-5 rounded-full", on ? "bg-white" : "bg-line")} />
      </span>
    </button>
  );
}

function Language({ onBack }: { onBack: () => void }) {
  const t = useTranslations("Settings");
  const current = useLocale();
  return (
    <Screen arrive heading title={t("language")} onBack={onBack}>
      <ul>
        {routing.locales.map((locale) => (
          <li key={locale}>
            <Link
              href="/settings"
              locale={locale}
              lang={locale}
              aria-current={locale === current ? "true" : undefined}
              onClick={() => {
                rememberLanguage(locale);
                if (locale === current) onBack();
              }}
              className={rowClass("min-h-15 text-lg font-semibold")}
            >
              <span className="flex-1">{LANGUAGES[locale]}</span>
              {locale === current && <Icon name="check" className="size-7" />}
            </Link>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

function City({
  city,
  error,
  onBack,
  onSave,
}: {
  city: string | null;
  error: string | null;
  onBack: () => void;
  onSave: (city: string) => void;
}) {
  const t = useTranslations("Settings");
  const [value, setValue] = useState(city ?? "");
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave(value);
  }
  return (
    <form onSubmit={submit} className="flex flex-1 flex-col">
      <Screen
        arrive
        heading
        title={t("city")}
        onBack={onBack}
        actions={<Button type="submit">{t("save")}</Button>}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="city">{t("yourCity")}</Label>
          <Input
            id="city"
            maxLength={60}
            autoComplete="address-level2"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-describedby="city-hint"
          />
          <p id="city-hint" className="text-soft text-sm">
            {t("cityHint")}
          </p>
        </div>
        {error && <ErrorLine>{error}</ErrorLine>}
      </Screen>
    </form>
  );
}

function Delete({ onBack, onGone }: { onBack: () => void; onGone: () => void }) {
  const t = useTranslations("Settings");
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** They were told that their Pro still renews, and may go on all the same. */
  const [anyway, setAnyway] = useState(false);
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/me${anyway ? "?anyway=1" : ""}`, { method: "DELETE" });
      onGone();
      setPersona(null);
      setSession(null);
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.reason === "renewal_running") setAnyway(true);
      setError(errorText(failure));
      setBusy(false);
    }
  }
  return (
    <Screen
      arrive
      title=""
      onBack={onBack}
      actions={
        <>
          {error && <ErrorLine>{error}</ErrorLine>}
          <Button variant="danger" onClick={remove} disabled={busy}>
            {t(anyway ? "deleteAnyway" : "delete")}
          </Button>
          <Button variant="link" size="sm" onClick={onBack} disabled={busy}>
            {t("cancel")}
          </Button>
        </>
      }
    >
      <h1 className="text-3xl">{t("delete")}</h1>
      <section>
        <h2 className="text-xl">{t("goesTitle")}</h2>
        <p>{t("goesBody")}</p>
      </section>
      <section>
        <h2 className="text-xl">{t("staysTitle")}</h2>
        <p>{t("staysBody")}</p>
      </section>
      <Notice tone="care" className="text-base font-semibold">
        {t("recordGoes")}
      </Notice>
    </Screen>
  );
}

function Gone() {
  const t = useTranslations("Settings");
  const router = useRouter();
  return (
    <Screen
      arrive
      title=""
      onBack={() => router.push("/")}
      className="justify-center"
      actions={
        <Link href="/start" className={buttonVariants({ variant: "outline" })}>
          {t("startAgain")}
        </Link>
      }
    >
      <LineDrawing shape="flat" />
      <h1 className="text-3xl">{t("deleted")}</h1>
      <p className="text-lg">{t("deletedBody")}</p>
    </Screen>
  );
}
