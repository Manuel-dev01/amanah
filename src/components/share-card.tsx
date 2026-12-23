"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { CopyButton } from "./copy-button";
import { Notice } from "./notice";
import { Button } from "./ui/button";

/** Shares the trust card as an image, or falls back to copying the link. */
export function ShareCard({ username, url }: { username: string; url: string }) {
  const t = useTranslations("Trust");
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function share() {
    setBusy(true);
    setFailed(false);
    const message = t("shareText", { url });
    try {
      const response = await fetch(`/api/card/${encodeURIComponent(username)}?locale=${locale}`);
      if (!response.ok) throw new Error(`Card ${response.status}`);
      const file = await response.blob();
      const filename = `amanah-${username}.png`;
      if (insidePiHost()) {
        const pi = await piReady();
        await pi.shareFile({ file, filename, mimeType: "image/png", message });
      } else {
        const files = [new File([file], filename, { type: "image/png" })];
        if (!navigator.canShare?.({ files })) throw new Error("Web Share is unavailable");
        await navigator.share({ files, text: message });
      }
    } catch (error) {
      // Closing the share sheet is a choice, not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        console.warn("[share]", error);
        setFailed(true);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Button variant="secondary" onClick={share} disabled={busy}>
          <Share2 aria-hidden />
          {t("share")}
        </Button>
        <CopyButton text={url} label={t("copyLink")} />
      </div>
      {failed && <Notice live>{t("shareFailed")}</Notice>}
    </div>
  );
}
