"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { useViewer } from "@/lib/client/session";
import { copyText, publicOrigin, shareText } from "@/lib/client/share";
import { INVITE_DAYS, MAX_REWARDS, type InviteStatus } from "@/lib/invites/terms";
import { useToast } from "./copy-button";
import { Screen } from "./frame";
import { Icon } from "./icons";
import { ErrorLine, Notice } from "./notice";
import { QrCode } from "./qr-code";
import { Facts } from "./record";
import { Button } from "./ui/button";

/** `rewards`: whether anyone can link a wallet yet, which is what earns the days of Pro. */
export function InviteView({ rewards }: { rewards: boolean }) {
  const username = useViewer();
  return username ? <Invite username={username} rewards={rewards} /> : null;
}

function Invite({ username, rewards }: { username: string; rewards: boolean }) {
  const t = useTranslations("Invite");
  const trust = useTranslations("Trust");
  const common = useTranslations("Common");
  const locale = useLocale();
  const [status, setStatus] = useState<InviteStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [toast, say] = useToast();
  const url =
    publicOrigin() + getPathname({ locale, href: `/join/${encodeURIComponent(username)}` });

  // The link works without the numbers, so a failure here isn't worth a stop.
  const load = useCallback(() => {
    api<InviteStatus>("/api/invites").then(setStatus, (error) => console.warn("[invite]", error));
  }, []);
  useEffect(load, [load]);

  const send = (how: Promise<"shared" | "copied" | void>) => {
    setFailed(false);
    how.then(
      (result) => result !== "shared" && say(common("linkCopied")),
      () => setFailed(true),
    );
  };
  return (
    <Screen
      title={t("title")}
      actions={
        <>
          {failed && <ErrorLine>{trust("shareFailed")}</ErrorLine>}
          <Button onClick={() => send(shareText(t("title"), t("message", { url })))}>
            <Icon name="share" />
            {t("share")}
          </Button>
          <Button variant="outline" onClick={() => send(copyText(url))}>
            <Icon name="link" />
            {trust("copyLink")}
          </Button>
        </>
      }
    >
      <h1 className="text-3xl">{t("heading")}</h1>
      <p className="text-lg">{rewards ? t("body", { days: INVITE_DAYS }) : t("joinBody")}</p>
      <div className="border-line rounded-2xl border-3 p-3">
        <QrCode value={url} label={t("qr")} />
        <p className="text-center text-sm">{t("qrHint")}</p>
      </div>
      {status && (
        <Facts
          rows={[
            [t("joined"), status.joined],
            rewards && [t("connected"), status.connected],
            rewards && [t("earned"), t("days", { count: status.days })],
          ]}
        />
      )}
      <Notice>
        <b>{t("fairTitle")}</b> {rewards && t("fairBody", { people: MAX_REWARDS })}
      </Notice>
      {toast}
    </Screen>
  );
}
