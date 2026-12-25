"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { useViewer } from "@/lib/client/session";
import { copyText, publicOrigin, wasDismissed } from "@/lib/client/share";
import { useWallet } from "@/lib/client/use-wallet";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { ConnectFirst } from "./connect-wallet";
import { Screen } from "./frame";
import { Icon } from "./icons";
import { BusyLine } from "./lines";
import { ErrorLine, Notice } from "./notice";
import { Button } from "./ui/button";

export function ShareRecord() {
  const username = useViewer();
  return username ? <ShareCard username={username} /> : null;
}

/** Shows the real card image, then shares that same file. */
function ShareCard({ username }: { username: string }) {
  const t = useTranslations("Trust");
  const common = useTranslations("Common");
  const locale = useLocale();
  const [card, setCard] = useState<{ file: File; preview: string } | null>(null);
  const [note, setNote] = useState<"copied" | "copyFailed" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const [noImage, setNoImage] = useState(false);
  const { wallet } = useWallet();
  const url = publicOrigin() + getPathname({ locale, href: `/u/${username}` });

  useEffect(() => {
    const controller = new AbortController();
    let preview = "";
    let left = false;
    const timer = setTimeout(() => controller.abort(), 25_000);
    // Loaded ahead: phones only open the share sheet right after a tap.
    fetch(`/api/card/${encodeURIComponent(username)}?locale=${locale}`, {
      signal: controller.signal,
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
      {wallet && !wallet.address && wallet.open && <ConnectFirst />}
      <Notice>
        <b>{t("cardHonest")}</b> {t("cardHonestBody")}
      </Notice>
    </Screen>
  );
}
