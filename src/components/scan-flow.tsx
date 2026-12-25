"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import { parseScan } from "@/lib/intents/scan";
import { insidePiApp, piReady, PiTimeoutError } from "@/lib/pi/sdk";
import { Screen } from "./frame";
import { Icon } from "./icons";
import { ErrorLine, Notice } from "./notice";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

const noSubscription = () => () => {};

export function ScanFlow() {
  const t = useTranslations("Scan");
  const common = useTranslations("Common");
  const errorText = useErrorText();
  const router = useRouter();
  const canScan = useSyncExternalStore(noSubscription, insidePiApp, () => true);
  const [typing, setTyping] = useState(false);
  /** Why the camera didn't open. */
  const [blocked, setBlocked] = useState<"blocked" | "slow" | null>(null);
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function open(raw: string) {
    setProblem(null);
    const configured = process.env.NEXT_PUBLIC_SITE_URL;
    const origins = [window.location.origin, ...(configured ? [new URL(configured).origin] : [])];
    const result = parseScan(raw, origins);
    if (result.kind === "unknown")
      return setProblem(typing || !canScan ? t("notFound") : t("notAmanah"));
    if (result.kind === "intent") return router.push(`/i/${result.id}`);
    if (result.kind === "page") return router.push(result.path);
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>(`/api/intents?code=AMN-${result.code}`);
      router.push(`/i/${id}`);
    } catch (error) {
      const missing = error instanceof ApiFailure && error.status === 404;
      setProblem(missing ? t("notFound") : errorText(error));
      setBusy(false);
    }
  }

  async function scan() {
    setProblem(null);
    setBlocked(null);
    setScanning(true);
    try {
      // No timeout: the person may take a while to line up the camera.
      const text = await (await piReady()).scanQrCode();
      if (text) await open(text); // null means they closed the scanner
    } catch (error) {
      console.warn("[scan]", error);
      setBlocked(error instanceof PiTimeoutError ? "slow" : "blocked");
    } finally {
      setScanning(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void open(code);
  }

  if (typing || !canScan) {
    return (
      <form onSubmit={submit} className="flex flex-1 flex-col">
        <Screen
          arrive={typing}
          heading
          title={t("typeTitle")}
          onBack={canScan ? () => setTyping(false) : undefined}
          actions={
            <Button type="submit" disabled={busy}>
              {t("open")}
            </Button>
          }
        >
          {!canScan && <Notice>{t("needPi")}</Notice>}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="code">{t("typeLabel")}</Label>
            <Input
              id="code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="AMN-7Q3K9F"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={problem !== null}
              aria-describedby="code-hint"
              className="display min-h-17 text-3xl font-extrabold uppercase"
            />
            <p id="code-hint" className="text-soft text-sm">
              {t("typeHint")}
            </p>
          </div>
          {problem && <ErrorLine>{problem}</ErrorLine>}
        </Screen>
      </form>
    );
  }

  return (
    <Screen
      heading
      title={t("title")}
      actions={
        <>
          <Button variant={blocked ? "default" : "outline"} onClick={() => setTyping(true)}>
            {blocked ? t("typeTitle") : t("typeInstead")}
          </Button>
          {blocked && (
            <Button variant="link" size="sm" onClick={scan} disabled={scanning}>
              {t("tryCamera")}
            </Button>
          )}
        </>
      }
    >
      {blocked ? (
        <div
          role="alert"
          className="bg-wash flex min-h-80 flex-col items-center justify-center gap-3 rounded-3xl p-6 text-center"
        >
          <Icon name="camera" className="size-11" />
          <h2 className="text-2xl">{t(blocked)}</h2>
          <p className="text-sm">{t(blocked === "slow" ? "slowBody" : "blockedBody")}</p>
        </div>
      ) : (
        <button
          type="button"
          onClick={scan}
          disabled={scanning || busy}
          className="bg-ink flex min-h-80 flex-col items-center justify-center gap-5 rounded-3xl p-6 text-lg font-bold text-white"
        >
          <span className="relative grid size-44 place-items-center">
            <svg viewBox="0 0 200 200" aria-hidden className="absolute inset-0">
              <path
                d="M4 50V24a20 20 0 0 1 20-20h26M150 4h26a20 20 0 0 1 20 20v26M196 150v26a20 20 0 0 1-20 20h-26M50 196H24a20 20 0 0 1-20-20v-26"
                fill="none"
                stroke="currentColor"
                strokeWidth="7"
                strokeLinecap="round"
              />
            </svg>
            <Icon name="camera" className="size-16" />
          </span>
          {scanning || busy ? common("working") : t("tap")}
        </button>
      )}
      {problem && <ErrorLine>{problem}</ErrorLine>}
    </Screen>
  );
}
