"use client";

import { useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { signIn } from "@/lib/client/pi-sign-in";
import { useViewer } from "@/lib/client/session";
import { useErrorText } from "@/lib/client/use-error-text";
import { insidePiHost } from "@/lib/pi/sdk";
import { Notice } from "./notice";
import { Loading } from "./states";
import { Button } from "./ui/button";

/** Shows its children to signed-in people, and the Pi sign-in to everyone else. */
export function SignInGate({ children }: { children: ReactNode }) {
  const viewer = useViewer();
  if (viewer === undefined) return <Loading />;
  if (viewer) return <div key={viewer}>{children}</div>;
  return <SignInCard />;
}

/** Render only after hydration: what it says depends on where the app is open. */
export function SignInCard() {
  const t = useTranslations("SignIn");
  const locale = useLocale();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      await signIn(locale);
    } catch (failure) {
      console.warn("[sign-in]", failure);
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bg-card space-y-4 rounded-xl border p-5">
      <div>
        <h2 className="text-lg font-bold">{t("title")}</h2>
        <p className="text-muted-foreground mt-1">{t("body")}</p>
      </div>
      {insidePiHost() ? (
        <Button size="lg" className="w-full" onClick={start} disabled={busy}>
          {busy ? t("busy") : t("button")}
        </Button>
      ) : (
        <p className="font-semibold">{t("openInPi")}</p>
      )}
      {error && (
        <Notice tone="danger" live>
          {error}
        </Notice>
      )}
    </section>
  );
}
