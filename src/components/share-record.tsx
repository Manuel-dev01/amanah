"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { MySettings } from "@/app/api/me/route";
import { getPathname } from "@/i18n/navigation";
import { api, credentials } from "@/lib/client/api";
import { useViewer } from "@/lib/client/session";
import { copyText, publicOrigin, wasDismissed } from "@/lib/client/share";
import { useErrorText } from "@/lib/client/use-error-text";
import type { WalletStatus } from "@/lib/payments/terms";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { AddWalletFirst } from "./connect-wallet";
import { Screen } from "./frame";
import { Icon } from "./icons";
import { BusyLine } from "./lines";
import { ErrorLine, Notice } from "./notice";
import { Button } from "./ui/button";

export function ShareRecord() {
  const username = useViewer();
  return username ? <ShareCard username={username} /> : null;
}

/**
 * Shows the real card image, then shares that same file. A record is private
 * until its owner says otherwise, so the first time this asks them.
 */
function ShareCard({ username }: { username: string }) {
  const t = useTranslations("Trust");
  const common = useTranslations("Common");
  const locale = useLocale();
  const [card, setCard] = useState<{ file: File; preview: string } | null>(null);
  const [note, setNote] = useState<"copied" | "copyFailed" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const [noImage, setNoImage] = useState(false);
  const errorText = useErrorText();
  const [me, setMe] = useState<{ settings: MySettings; wallet: WalletStatus } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadMe = useCallback(
    () =>
      api<NonNullable<typeof me>>("/api/me").then(setMe, (failure) => setError(errorText(failure))),
    [errorText],
  );
  useEffect(() => void loadMe(), [loadMe]);
  const url = publicOrigin() + getPathname({ locale, href: `/u/${username}` });

  useEffect(() => {
    const controller = new AbortController();
    let preview = "";
    let left = false;
    const timer = setTimeout(() => controller.abort(), 25_000);
    // Loaded ahead: phones only open the share sheet right after a tap.
    fetch(`/api/card/${encodeURIComponent(username)}?locale=${locale}`, {
      signal: controller.signal,
      headers: credentials(),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Card ${response.status}`);
        const file = new File([await response.blob()], `amanah-${username}.png`, {
          type: "image/png",
        });
        if (left) return;
        preview = URL.createObjectURL(file);
        setCard({ file, preview });
      })
      .catch((error) => {
        if (left) return;
        console.warn("[share]", error);
        setNoImage(true);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      left = true;
      clearTimeout(timer);
      controller.abort();
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [username, locale]);

  async function share() {
    if (!card) return;
    setBusy(true);
    setNote(null);
    const message = t("shareText", { url });
    const { file } = card;
    try {
      if (insidePiHost()) {
        const pi = await piReady();
        await pi.shareFile({ file, filename: file.name, mimeType: "image/png", message });
      } else {
        const files = [file];
        if (!navigator.canShare?.({ files })) throw new Error("Web Share is unavailable");
        await navigator.share({ files, text: message });
      }
    } catch (error) {
      if (!wasDismissed(error)) {
        console.warn("[share]", error);
        setNote("failed");
      }
    } finally {
      setBusy(false);
    }
  }
  async function makePublic() {
    setBusy(true);
    setError(null);
    try {
      const settings = await api<MySettings>("/api/me", {
        method: "PATCH",
        json: { recordPublic: true },
      });
      setMe((old) => old && { ...old, settings });
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  const copy = () =>
    copyText(url).then(
      () => setNote("copied"),
      () => setNote("copyFailed"),
    );

  return (
    <Screen
      heading
      title={t("shareTitle")}
      actions={
        <>
          {error && <ErrorLine>{error}</ErrorLine>}
          {!me ? (
            error && (
              <Button
                onClick={() => {
                  setError(null);
                  void loadMe();
                }}
              >
                {common("retry")}
              </Button>
            )
          ) : me.settings.recordPublic ? (
            <>
              <Button onClick={share} disabled={!card || busy}>
                <Icon name="share" />
                {t("shareImage")}
              </Button>
              <Button variant="outline" onClick={copy}>
                <Icon name="link" />
                <span aria-live="polite">
                  {note === "copied" ? common("linkCopied") : t("copyLink")}
                </span>
              </Button>
            </>
          ) : (
            <Button onClick={makePublic} disabled={busy}>
              {t("publicButton")}
            </Button>
          )}
        </>
      }
    >
      <div className="border-line grid aspect-square place-items-center overflow-hidden rounded-2xl border-3">
        {card ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local object URL
          <img src={card.preview} alt={t("cardAlt")} className="block size-full" />
        ) : (
          <div role="status" className="w-full p-6">
            {!noImage && <BusyLine />}
            <p className="font-semibold">{t(noImage ? "noImage" : "makingImage")}</p>
          </div>
        )}
      </div>
      {note === "failed" && <ErrorLine>{t("shareFailed")}</ErrorLine>}
      {note === "copyFailed" && (
        <div>
          <ErrorLine>{common("copyFailed")}</ErrorLine>
          <p className="pt-1.5 font-bold break-all select-all">{url}</p>
        </div>
      )}
      {me && !me.settings.recordPublic && (
        <Notice className="text-base">
          <b className="block">{t("publicTitle")}</b> {t("publicBody")}
        </Notice>
      )}
      {me && !me.wallet.address && !me.wallet.payout && <AddWalletFirst />}
      <Notice>
        <b>{t("cardHonest")}</b> {t("cardHonestBody")}
      </Notice>
    </Screen>
  );
}
