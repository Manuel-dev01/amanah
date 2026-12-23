"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { useViewer } from "@/lib/client/session";
import { copyText, wasDismissed } from "@/lib/client/share";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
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
  const [note, setNote] = useState<"copied" | "failed" | "noImage" | null>(null);
  const [busy, setBusy] = useState(false);
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || window.location.origin;
  const url = origin + getPathname({ locale, href: `/u/${username}` });

  useEffect(() => {
    const controller = new AbortController();
    let preview = "";
    // Loaded ahead: phones only open the share sheet right after a tap.
    fetch(`/api/card/${encodeURIComponent(username)}?locale=${locale}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Card ${response.status}`);
        const file = new File([await response.blob()], `amanah-${username}.png`, {
          type: "image/png",
        });
        if (controller.signal.aborted) return;
        preview = URL.createObjectURL(file);
        setCard({ file, preview });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn("[share]", error);
        setNote("noImage");
      });
    return () => {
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
      () => setNote("failed"),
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
            {note !== "noImage" && <BusyLine />}
            <p className="font-semibold">{t(note === "noImage" ? "noImage" : "makingImage")}</p>
          </div>
        )}
      </div>
      {note === "failed" && <ErrorLine>{t("shareFailed")}</ErrorLine>}
      <Notice>
        <b>{t("cardHonest")}</b> {t("cardHonestBody")}
      </Notice>
    </Screen>
  );
}
