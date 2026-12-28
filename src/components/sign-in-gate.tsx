"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { signIn } from "@/lib/client/pi-sign-in";
import { useViewer } from "@/lib/client/session";
import { useErrorText } from "@/lib/client/use-error-text";
import { publicPage } from "@/lib/client/share";
import { insidePiApp } from "@/lib/pi/sdk";
import { DevBar } from "./dev-bar";
import { Screen } from "./frame";
import { ErrorLine } from "./notice";
import { People } from "./people";
import { PiBrowserSteps } from "./pi-browser-steps";
import { Loading } from "./states";
import { Button } from "./ui/button";

/** Shows its children to signed-in people, and the Pi sign-in to everyone else. */
export function SignInGate({ children }: { children: ReactNode }) {
  const viewer = useViewer();
  if (viewer === undefined) return <Loading />;
  if (viewer === null) return <SignInScreen />;
  return (
    <div key={viewer} className="flex flex-1 flex-col">
      {children}
    </div>
  );
}

export function useSignIn() {
  const locale = useLocale();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Resolves with whether they are signed in now. */
  async function start(): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await signIn(locale);
      return true;
    } catch (failure) {
      console.warn("[sign-in]", failure);
      setError(errorText(failure));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { start, busy, error };
}

/** Render only after hydration: what it says depends on where the app is open. */
export function SignInScreen({ onBack }: { onBack?: () => void }) {
  const path = usePathname();
  const t = useTranslations("SignIn");
  const common = useTranslations("Common");
  const { start, busy, error } = useSignIn();
  const inside = insidePiApp();
  return (
    <Screen
      title=""
      onBack={onBack}
      arrive={onBack !== undefined}
      className="justify-center"
      actions={
        <>
          {inside && (
            <Button onClick={start} disabled={busy}>
              {busy ? t("busy") : error ? common("retry") : t("button")}
            </Button>
          )}
          <p className="text-soft text-center text-sm">{t("independent")}</p>
          <DevBar />
        </>
      }
    >
      <People count={1} perRow={2} width={190} className="mx-auto max-w-48" />
      <h1 className="text-3xl">{t("title")}</h1>
      <p className="text-lg">{t("body")}</p>
      {!inside && (
        <div className="-mx-4">
          <PiBrowserSteps title={t("openInPi")} last={t("openInPi3")} url={publicPage(path)} />
        </div>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
    </Screen>
  );
}

/** Before a signed-out buyer pays: without a name their payment can't join a record. */
export function SignInFirst({
  name,
  onBack,
  onSkip,
}: {
  name: string;
  onBack: () => void;
  onSkip: () => void;
}) {
  const t = useTranslations("SignIn");
  const { start, busy, error } = useSignIn();
  return (
    <Screen
      arrive
      title=""
      onBack={onBack}
      className="justify-center"
      actions={
        <>
          {error && <ErrorLine>{error}</ErrorLine>}
          <Button onClick={start} disabled={busy}>
            {busy ? t("busy") : t("button")}
          </Button>
          <Button variant="link" size="sm" onClick={onSkip} disabled={busy}>
            {t("skip")}
          </Button>
        </>
      }
    >
      <People count={1} perRow={2} width={190} className="mx-auto max-w-48" />
      <h1 className="text-3xl">{t("firstTitle")}</h1>
      <p className="text-lg">{t("countNote", { name })}</p>
      <p>{t("skipNote", { name })}</p>
    </Screen>
  );
}
