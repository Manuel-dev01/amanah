"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { insidePiHost, piReady, withTimeout } from "@/lib/pi/sdk";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { Notice } from "./notice";
import { Button } from "./ui/button";

/**
 * The one action on a trust page that needs Pi Browser. On PiNet, Pi offers
 * the download itself; in any other browser we say what to do.
 */
export function PaySellerButton({ username }: { username: string }) {
  const t = useTranslations("Trust");
  const router = useRouter();
  const [outside, setOutside] = useState(false);

  async function go() {
    if (insidePiHost()) {
      try {
        const pi = await piReady(5000);
        const { hostApp } = await withTimeout("Host info", pi.getPiHostAppInfo(), 5000);
        if (hostApp === "pi-net") return await pi.showDownloadPiBrowserModal();
        return router.push(`/u/${username}/pay`);
      } catch (error) {
        console.warn("[pay-seller]", error);
      }
    } else if (devPersonasEnabled()) {
      return router.push(`/u/${username}/pay`);
    }
    setOutside(true);
  }

  return (
    <div className="space-y-3">
      <Button size="lg" className="w-full" onClick={go}>
        {t("pay")}
      </Button>
      {outside && <Notice live>{t("payOutside", { name: username })}</Notice>}
    </div>
  );
}
