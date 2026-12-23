"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/client/api";
import { setPersona } from "@/lib/client/persona";
import { signOut } from "@/lib/client/pi-sign-in";
import { setSession, useViewer } from "@/lib/client/session";
import { useErrorText } from "@/lib/client/use-error-text";
import { Notice } from "./notice";
import { Failed, Loading } from "./states";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

/** City, signing out and account deletion. Nothing to show when signed out. */
export function AccountSettings() {
  const t = useTranslations("Settings");
  const viewer = useViewer();
  const [deleted, setDeleted] = useState(false);
  if (deleted) return <Notice live>{t("deleted")}</Notice>;
  if (!viewer) return null;
  return (
    <div key={viewer} className="space-y-8">
      <City />
      <SignOut username={viewer} />
      <DeleteAccount
        onDeleted={() => {
          setDeleted(true);
          setPersona(null);
          setSession(null);
        }}
      />
    </div>
  );
}

function City() {
  const t = useTranslations("Settings");
  const errorText = useErrorText();
  const [city, setCity] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api<{ city: string | null }>("/api/me").then((me) => setCity(me.city ?? ""), setLoadError);
  }, []);
  if (loadError) return <Failed error={loadError} />;
  if (city === null) return <Loading />;

  async function save(event: FormEvent) {
    event.preventDefault();
    setStatus(null);
    try {
      await api("/api/me", { method: "PATCH", json: { city } });
      setStatus({ ok: true, text: t("saved") });
    } catch (error) {
      setStatus({ ok: false, text: errorText(error) });
    }
  }

  return (
    <form onSubmit={save} className="space-y-2">
      <Label htmlFor="city">{t("city")}</Label>
      <div className="flex gap-2">
        <Input
          id="city"
          maxLength={60}
          autoComplete="address-level2"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          aria-describedby="city-hint"
        />
        <Button type="submit" variant="secondary">
          {t("save")}
        </Button>
      </div>
      <p id="city-hint" className="text-muted-foreground text-sm">
        {t("cityHint")}
      </p>
      {status && (
        <Notice tone={status.ok ? "info" : "danger"} live>
          {status.text}
        </Notice>
      )}
    </form>
  );
}

function SignOut({ username }: { username: string }) {
  const t = useTranslations("SignIn");
  async function leave() {
    setPersona(null);
    // Signed out on this device either way. An unreached session just expires.
    await signOut().catch((error) => console.warn("[sign-out]", error));
  }
  return (
    <section className="space-y-3">
      <p className="text-muted-foreground">{t("signedInAs", { username })}</p>
      <Button variant="outline" onClick={leave}>
        {t("signOut")}
      </Button>
    </section>
  );
}

function DeleteAccount({ onDeleted }: { onDeleted: () => void }) {
  const t = useTranslations("Settings");
  const errorText = useErrorText();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/me", { method: "DELETE" });
      onDeleted();
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3">
      <h2 className="text-xl font-extrabold tracking-tight">{t("deleteTitle")}</h2>
      <p>{t("deleteBody")}</p>
      {asking ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Button variant="danger" onClick={remove} disabled={busy}>
            {t("deleteConfirm")}
          </Button>
          <Button variant="outline" onClick={() => setAsking(false)} disabled={busy}>
            {t("cancel")}
          </Button>
        </div>
      ) : (
        <Button variant="outline" onClick={() => setAsking(true)}>
          {t("delete")}
        </Button>
      )}
      {error && (
        <Notice tone="danger" live>
          {error}
        </Notice>
      )}
    </section>
  );
}
