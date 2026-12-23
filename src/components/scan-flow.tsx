"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { ScanLine } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import { parseScan } from "@/lib/intents/scan";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { Notice } from "./notice";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

const noSubscription = () => () => {};

export function ScanFlow() {
  const t = useTranslations("Scan");
  const errorText = useErrorText();
  const router = useRouter();
  const canScan = useSyncExternalStore(noSubscription, insidePiHost, () => true);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function open(raw: string) {
    setProblem(null);
    const configured = process.env.NEXT_PUBLIC_SITE_URL;
    const origins = [window.location.origin, ...(configured ? [new URL(configured).origin] : [])];
    const result = parseScan(raw, origins);
    if (result.kind === "unknown") return setProblem(t("notAmanah"));
    if (result.kind === "intent") return router.push(`/i/${result.id}`);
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
    try {
      // No timeout: the person may take a while to line up the camera.
      const text = await (await piReady()).scanQrCode();
      if (text) await open(text); // null means they closed the scanner
    } catch (error) {
      console.warn("[scan]", error);
      setProblem(t("failed"));
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (code.trim()) void open(code);
  }

  return (
    <div className="space-y-8">
      {canScan ? (
        <div className="space-y-3">
          <p className="text-muted-foreground">{t("scanBody")}</p>
          <Button size="lg" className="min-h-32 w-full flex-col [&_svg]:size-12" onClick={scan}>
            <ScanLine aria-hidden />
            {t("scan")}
          </Button>
        </div>
      ) : (
        <Notice>{t("needPi")}</Notice>
      )}
      {problem && (
        <Notice tone="danger" live>
          {problem}
        </Notice>
      )}
      <form onSubmit={submit} className="space-y-2">
        <Label htmlFor="code">{t("manual")}</Label>
        <div className="flex gap-2">
          <Input
            id="code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-describedby="code-hint"
            className="font-mono text-lg uppercase"
          />
          <Button type="submit" variant="secondary" disabled={busy}>
            {t("go")}
          </Button>
        </div>
        <p id="code-hint" className="text-muted-foreground text-sm">
          {t("manualHint")}
        </p>
      </form>
    </div>
  );
}
