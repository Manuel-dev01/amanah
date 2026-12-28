"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { MySettings } from "@/app/api/me/route";
import { getPathname } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { useViewer } from "@/lib/client/session";
import { publicOrigin } from "@/lib/client/share";
import { useErrorText } from "@/lib/client/use-error-text";
import type { WalletStatus } from "@/lib/payments/terms";
import { AddWalletFirst } from "./connect-wallet";
import { ErrorLine, Notice } from "./notice";
import { SharePicture } from "./share-picture";
import { Switch } from "./switch";
import { Button } from "./ui/button";

export function ShareRecord() {
  const username = useViewer();
  return username ? <ShareCard username={username} /> : null;
}

/**
 * A record is private until its owner says otherwise, so the first time they
 * share something this asks them. `ask` takes the place of the share buttons.
 */
export function usePublicRecord(): {
  ask: ReactNode;
  notes: ReactNode;
  settings: MySettings | null;
  change: (changes: object) => Promise<void>;
} {
  const t = useTranslations("Trust");
  const common = useTranslations("Common");
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<{ settings: MySettings; wallet: WalletStatus } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      api<NonNullable<typeof me>>("/api/me").then(setMe, (failure) => setError(errorText(failure))),
    [errorText],
  );
  useEffect(() => void load(), [load]);

  async function change(changes: object) {
    setBusy(true);
    setError(null);
    try {
      const settings = await api<MySettings>("/api/me", {
        method: "PATCH",
        json: changes,
      });
      setMe((old) => old && { ...old, settings });
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  const shown = me?.settings.recordPublic;
  return {
    settings: me?.settings ?? null,
    change,
    ask: shown ? null : (
      <>
        {error && <ErrorLine>{error}</ErrorLine>}
        {me ? (
          <Button onClick={() => change({ recordPublic: true })} disabled={busy}>
            {t("publicButton")}
          </Button>
        ) : (
          error && (
            <Button
              onClick={() => {
                setError(null);
                void load();
              }}
            >
              {common("retry")}
            </Button>
          )
        )}
      </>
    ),
    notes: me && (
      <>
        {!shown && (
          <Notice className="text-base">
            <b className="block">{t("publicTitle")}</b> {t("publicBody")}
          </Notice>
        )}
        {!me.wallet.address && !me.wallet.payout && (
          <AddWalletFirst returning={me.wallet.returning} />
        )}
      </>
    ),
  };
}

function ShareCard({ username }: { username: string }) {
  const t = useTranslations("Trust");
  const locale = useLocale();
  const check = useTranslations("Check");
  const { ask, notes, settings, change } = usePublicRecord();
  const url = publicOrigin() + getPathname({ locale, href: `/u/${username}` });
  return (
    <SharePicture
      title={t("shareTitle")}
      src={`/api/card/${encodeURIComponent(username)}?locale=${locale}`}
      filename={`amanah-${username}.png`}
      alt={t("cardAlt")}
      link={url}
      message={t("shareText", { url })}
      instead={ask}
    >
      {notes}
      <Notice>
        <b>{t("cardHonest")}</b> {t("cardHonestBody")}
      </Notice>
      {settings?.recordPublic && (
        <Switch
          label={check("letCheck")}
          hint={check("letCheckHint")}
          on={settings.checkable}
          onChange={(on) => change({ checkable: on })}
        />
      )}
    </SharePicture>
  );
}
