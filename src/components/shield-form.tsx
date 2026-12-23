"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ImagePlus,
  OctagonAlert,
  ShieldCheck,
  ShieldQuestion,
  TriangleAlert,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { api, ApiFailure } from "@/lib/client/api";
import { shrinkImage } from "@/lib/client/shrink-image";
import { useErrorText } from "@/lib/client/use-error-text";
import { redactSecrets } from "@/lib/shield/redact";
import { runRules, verdictFromRules } from "@/lib/shield/rules";
import type { ShieldResult } from "@/lib/shield/service";
import { Notice } from "./notice";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

type Image = Awaited<ReturnType<typeof shrinkImage>>;
const MAX_IMAGES = 3;

export function ShieldForm() {
  const t = useTranslations("Shield");
  const locale = useLocale();
  const errorText = useErrorText();
  const [text, setText] = useState("");
  const [images, setImages] = useState<Image[]>([]);
  const [result, setResult] = useState<ShieldResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  async function addImages(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    setError(null);
    try {
      const added = await Promise.all(files.map((file) => shrinkImage(file)));
      setImages((current) => [...current, ...added].slice(0, MAX_IMAGES));
    } catch {
      setError(t("badImage"));
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setResult(null);
    // Strip a pasted passphrase here, so it never leaves the phone.
    const clean = redactSecrets(text);
    const hits = runRules(clean.text);
    const verdict = verdictFromRules(hits);
    const local = (aiSkipped: ShieldResult["aiSkipped"]): ShieldResult => ({
      verdict: verdict === "safe" && images.length > 0 ? "unchecked" : verdict,
      ruleCodes: hits.map((hit) => hit.code),
      reasons: [],
      nextStep: null,
      source: "rules",
      aiSkipped,
      redacted: clean.redacted,
    });
    if (verdict === "likely_scam") return setResult(local("clear_pattern"));

    setBusy(true);
    try {
      const counterparty = new URLSearchParams(window.location.search).get("with") ?? undefined;
      const answer = await api<ShieldResult>("/api/shield", {
        method: "POST",
        json: { text: clean.text, images, locale, counterparty },
      });
      setResult({ ...answer, redacted: answer.redacted || clean.redacted });
    } catch (failure) {
      // Offline still gets the basic check, clearly labelled as one.
      if (failure instanceof ApiFailure && failure.status === 0) setResult(local("unavailable"));
      else setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  const empty = text.trim() === "" && images.length === 0;
  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="evidence">{t("label")}</Label>
          <Textarea
            id="evidence"
            rows={6}
            maxLength={12_000}
            placeholder={t("placeholder")}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-describedby="evidence-privacy"
          />
          <p id="evidence-privacy" className="text-muted-foreground text-sm">
            {t("privacy")}
          </p>
        </div>
        {images.length > 0 && (
          <ul className="flex flex-wrap gap-3">
            {images.map((image, i) => (
              <li key={i} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL */}
                <img
                  src={`data:${image.mediaType};base64,${image.data}`}
                  alt={t("imageAlt", { number: i + 1 })}
                  className="h-28 w-20 rounded-md border object-cover"
                />
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t("removeImage", { number: i + 1 })}
                  className="absolute -top-3 -right-3 rounded-full"
                  onClick={() => setImages((all) => all.filter((_, index) => index !== i))}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={addImages} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Button
            variant="outline"
            onClick={() => fileInput.current?.click()}
            disabled={images.length >= MAX_IMAGES}
          >
            <ImagePlus aria-hidden />
            {t("addImage")}
          </Button>
          <Button type="submit" disabled={busy || empty}>
            {busy ? t("checking") : t("submit")}
          </Button>
        </div>
      </form>
      {error && (
        <Notice tone="danger" live>
          {error}
        </Notice>
      )}
      {result && (
        <section ref={resultRef} tabIndex={-1} aria-live="polite" className="outline-none">
          <Result result={result} />
        </section>
      )}
    </div>
  );
}

const LOOK = {
  safe: { Icon: ShieldCheck, tone: "bg-secondary text-secondary-foreground" },
  unchecked: { Icon: ShieldQuestion, tone: "bg-caution-soft text-caution" },
  caution: { Icon: TriangleAlert, tone: "bg-caution-soft text-caution" },
  likely_scam: { Icon: OctagonAlert, tone: "bg-destructive text-white" },
};

function Result({ result }: { result: ShieldResult }) {
  const t = useTranslations("Shield");
  const { Icon, tone } = LOOK[result.verdict];
  const reasons =
    result.reasons.length > 0
      ? result.reasons
      : result.ruleCodes.slice(0, 3).map((code) => t(`rules.${code}`));
  return (
    <div className="bg-card overflow-hidden rounded-xl">
      <div className={`flex gap-3 p-4 ${tone}`}>
        <Icon className="mt-0.5 size-7 shrink-0" aria-hidden />
        <div>
          <h2 className="text-xl font-extrabold">{t(result.verdict)}</h2>
          <p>{t(`${result.verdict}Body`)}</p>
        </div>
      </div>
      <div className="space-y-4 p-4 empty:hidden">
        {result.redacted && <Notice tone="danger">{t("redacted")}</Notice>}
        {reasons.length > 0 && (
          <div>
            <h3 className="font-bold">{t("why")}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
        {result.nextStep && (
          <div>
            <h3 className="font-bold">{t("next")}</h3>
            <p className="mt-1">{result.nextStep}</p>
          </div>
        )}
        {result.source === "rules" && result.aiSkipped !== "clear_pattern" && (
          <p className="text-muted-foreground text-sm">
            {result.aiSkipped === "daily_limit" ? t("dailyLimit") : t("basicOnly")}
          </p>
        )}
      </div>
    </div>
  );
}
