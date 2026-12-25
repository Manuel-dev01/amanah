"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { useViewer } from "@/lib/client/session";
import { copyText } from "@/lib/client/share";
import { shrinkImage } from "@/lib/client/shrink-image";
import { useErrorText } from "@/lib/client/use-error-text";
import { insidePiApp } from "@/lib/pi/sdk";
import { redactSecrets } from "@/lib/shield/redact";
import { runRules, verdictFromRules } from "@/lib/shield/rules";
import type { ShieldResult } from "@/lib/shield/service";
import { rowClass, Screen, TabScreen, TabTitle } from "./frame";
import { Icon } from "./icons";
import { LineDrawing, type LineShape } from "./lines";
import { ErrorLine, Notice } from "./notice";
import { useSignIn } from "./sign-in-gate";
import { Loading } from "./states";
import { Button, buttonVariants } from "./ui/button";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

type Image = Awaited<ReturnType<typeof shrinkImage>>;
const MAX_IMAGES = 3;

const counterparty = () => new URLSearchParams(window.location.search).get("with") ?? undefined;

export function ShieldForm() {
  const t = useTranslations("Shield");
  const safety = useTranslations("Safety");
  const locale = useLocale();
  const errorText = useErrorText();
  const viewer = useViewer();
  const [text, setText] = useState("");
  const [images, setImages] = useState<Image[]>([]);
  const [result, setResult] = useState<ShieldResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function addImages(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    const free = MAX_IMAGES - images.length;
    setError(files.length > free ? t("tooManyImages", { max: MAX_IMAGES }) : null);
    // One at a time: three big photos at once can crash a small phone.
    for (const file of files.slice(0, free)) {
      try {
        const image = await shrinkImage(file);
        setImages((current) => [...current, image].slice(0, MAX_IMAGES));
      } catch {
        setError(t("badImage"));
      }
    }
  }

  /**
   * The phone has the basic answer already, so nobody waits for this. It only
   * counts in the weekly totals, which take signed-in people. The words aren't saved.
   */
  function count(words: string) {
    if (!viewer || !words.trim() || words.trim() === t("example")) return;
    api("/api/shield", { method: "POST", json: { text: words, images: [], locale } }).catch(
      (failure) => console.warn("[shield]", failure),
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void check();
  }

  /** The AI only reads it once someone has agreed to send it there. */
  async function check(askAi = false) {
    if (text.trim() === "" && images.length === 0) return setError(t("empty"));
    setError(null);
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
    if (verdict === "likely_scam") {
      count(clean.text);
      return setResult(local("clear_pattern"));
    }
    if (!askAi) {
      count(clean.text);
      return setResult(local(viewer ? "not_asked" : "signed_out"));
    }

    setBusy(true);
    try {
      const answer = await api<ShieldResult>("/api/shield", {
        method: "POST",
        json: { text: clean.text, images, locale, counterparty: counterparty(), askAi },
        timeout: 100_000,
      });
      setResult({ ...answer, redacted: answer.redacted || clean.redacted });
    } catch (failure) {
      // Offline or too often still gets the basic check, clearly labelled as one.
      const basic = failure instanceof ApiFailure && [0, 429].includes(failure.status);
      if (basic) setResult(local("unavailable"));
      else setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  if (busy) return <Loading title={t("reading")} body={t("readingBody")} />;
  if (result) {
    return (
      <Result
        result={result}
        onBack={() => setResult(null)}
        onAgain={() => void check()}
        onAskAi={() => void check(true)}
        onAnother={() => {
          setResult(null);
          setText("");
          setImages([]);
        }}
      />
    );
  }

  return (
    <TabScreen header={<TabTitle>{t("title")}</TabTitle>}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p>{t("intro")}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="evidence">{t("label")}</Label>
          <Textarea
            id="evidence"
            rows={6}
            maxLength={12_000}
            placeholder={t("placeholder")}
            value={text}
            onChange={(event) => {
              setError(null);
              setText(event.target.value);
            }}
            aria-describedby="evidence-privacy"
          />
        </div>
        {images.length > 0 && (
          <ul className="flex flex-wrap gap-4 pt-2">
            {images.map((image, i) => (
              <li key={i} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL */}
                <img
                  src={`data:${image.mediaType};base64,${image.data}`}
                  alt={t("imageAlt", { number: i + 1 })}
                  className="border-line h-28 w-20 rounded-lg border-2 object-cover"
                />
                <Button
                  size="icon"
                  aria-label={t("removeImage", { number: i + 1 })}
                  className="absolute -top-4 -right-4 rounded-full"
                  onClick={() => setImages((all) => all.filter((_, index) => index !== i))}
                >
                  <Icon name="close" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {error && <ErrorLine>{error}</ErrorLine>}
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={addImages} />
        <div className="pair">
          <Button
            variant="outline"
            className="px-2"
            onClick={() => fileInput.current?.click()}
            disabled={images.length >= MAX_IMAGES}
          >
            <Icon name="picture" />
            {t("addImage")}
          </Button>
          <Button
            variant="link"
            className="px-1 text-base"
            onClick={() => {
              setError(null);
              setText(t("example"));
            }}
          >
            {t("useExample")}
          </Button>
        </div>
        <Button type="submit">{t("submit")}</Button>
        <p id="evidence-privacy" className="text-soft text-sm">
          {t("privacy")}
        </p>
      </form>
      <Link href="/safety" className={rowClass("font-semibold")}>
        <span className="flex-1">{safety("link")}</span>
        <Icon name="next" className="size-5" />
      </Link>
    </TabScreen>
  );
}

const LOOK: Record<ShieldResult["verdict"], { shape: LineShape; band: string }> = {
  safe: { shape: "flat", band: "bg-wash" },
  unchecked: { shape: "broken", band: "bg-wash" },
  caution: { shape: "wavy", band: "bg-care" },
  likely_scam: { shape: "tangled", band: "bg-problem-wash" },
};

function Result({
  result,
  onBack,
  onAgain,
  onAskAi,
  onAnother,
}: {
  result: ShieldResult;
  onBack: () => void;
  /** Checks the same message once more. */
  onAgain: () => void;
  onAskAi: () => void;
  onAnother: () => void;
}) {
  const t = useTranslations("Shield");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  const router = useRouter();
  const signInText = useTranslations("SignIn");
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const signIn = useSignIn();
  const { verdict, aiSkipped } = result;
  const signedOut = result.source === "rules" && aiSkipped === "signed_out";
  const canAsk = aiSkipped === "not_asked";
  const { shape, band } = LOOK[verdict];
  const scam = verdict === "likely_scam";
  const reasons =
    result.reasons.length > 0
      ? result.reasons
      : result.ruleCodes.slice(0, 3).map((code) => t(`rules.${code}`));

  const primary = scam ? (
    <Button
      onClick={() =>
        copyText(t("warning")).then(
          () => setCopied("yes"),
          () => setCopied("failed"),
        )
      }
    >
      <span aria-live="polite">{copied === "yes" ? common("copied") : t("copyWarning")}</span>
    </Button>
  ) : signedOut && insidePiApp() ? (
    <Button onClick={() => signIn.start().then((done) => done && onAgain())} disabled={signIn.busy}>
      {signIn.busy ? signInText("busy") : signInText("button")}
    </Button>
  ) : verdict === "unchecked" && canAsk ? (
    <Button onClick={onAskAi}>{t("askButton")}</Button>
  ) : verdict === "unchecked" ? (
    <Button onClick={onBack}>{common("retry")}</Button>
  ) : counterparty() ? (
    <Button onClick={() => router.back()}>{trust("backToSeller")}</Button>
  ) : (
    <Link href="/scan" className={buttonVariants()}>
      {t("scanSeller")}
    </Link>
  );

  return (
    <Screen
      arrive
      title={t("title")}
      onBack={onBack}
      className="pt-0"
      actions={
        <>
          {copied === "failed" && (
            <div>
              <ErrorLine>{common("copyFailed")}</ErrorLine>
              <p className="pt-1.5 text-sm select-all">{t("warning")}</p>
            </div>
          )}
          {signIn.error && <ErrorLine>{signIn.error}</ErrorLine>}
          {primary}
          <Button variant="link" size="sm" onClick={onAnother}>
            {t("another")}
          </Button>
        </>
      }
    >
      <div className={cn("-mx-4 flex flex-col gap-2 px-4 pt-3.5 pb-4", band)}>
        <LineDrawing shape={shape} className="w-31" />
        <h1 className={cn("text-3xl", scam && "text-problem")}>
          {t(
            verdict !== "unchecked"
              ? verdict
              : signedOut
                ? "pictureSignedOut"
                : canAsk
                  ? "pictureAsk"
                  : "unchecked",
          )}
        </h1>
        <p>
          {verdict !== "unchecked"
            ? t(`${verdict}Body`)
            : signedOut
              ? t("pictureSignedOutBody")
              : canAsk
                ? t("pictureAskBody")
                : aiSkipped === "daily_limit"
                  ? t("pictureLimitBody")
                  : t("uncheckedBody")}
        </p>
      </div>
      {result.redacted && (
        <Notice tone="care" className="font-semibold">
          {t("redacted")}
        </Notice>
      )}
      {reasons.length > 0 && (
        <ul aria-label={t("why")}>
          {reasons.map((reason) => (
            <li key={reason} className="flex gap-3 border-t py-2">
              <span
                aria-hidden
                className={cn(
                  "mt-2.5 h-1 w-3.5 shrink-0 rounded-full",
                  scam ? "bg-problem" : "bg-line",
                )}
              />
              <span className="min-w-0 break-words">{reason}</span>
            </li>
          ))}
        </ul>
      )}
      {!(verdict === "unchecked" && canAsk) && (
        <Notice>
          <h2 className="text-soft font-sans text-sm font-bold tracking-normal">{t("next")}</h2>
          <p className="text-lg font-semibold">{result.nextStep ?? t(`nextStep.${verdict}`)}</p>
        </Notice>
      )}
      {canAsk && (
        <section className="flex flex-col gap-2.5 border-t pt-4">
          {verdict !== "unchecked" && <h2 className="text-xl">{t("askTitle")}</h2>}
          <p className="text-sm">{t("askBody")}</p>
          {verdict !== "unchecked" && (
            <Button variant="outline" size="sm" onClick={onAskAi}>
              {t("askButton")}
            </Button>
          )}
        </section>
      )}
      {result.source === "rules" && aiSkipped !== "clear_pattern" && verdict !== "unchecked" && (
        <p className="text-soft text-sm">
          {aiSkipped === "daily_limit" ? t("dailyLimit") : t("basicOnly")}
          {signedOut && ` ${t("fullSignIn")}`}
        </p>
      )}
      {signedOut && !insidePiApp() && (
        <p className="text-sm font-semibold">{signInText("openInPi")}</p>
      )}
    </Screen>
  );
}
