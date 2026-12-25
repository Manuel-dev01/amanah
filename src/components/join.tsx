"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { flushSync } from "react-dom";
import { useRouter } from "@/i18n/navigation";
import { reachPiBrowser } from "@/lib/client/pi-net";
import { useViewer } from "@/lib/client/session";
import { PiBrowserSteps } from "./pi-browser-steps";
import { Button } from "./ui/button";

export function JoinButton({ url }: { url: string }) {
  const t = useTranslations("Invite");
  const router = useRouter();
  const viewer = useViewer();
  const [outside, setOutside] = useState(false);
  const [busy, setBusy] = useState(false);
  const steps = useRef<HTMLElement>(null);

  async function join() {
    setBusy(true);
    const where = await reachPiBrowser().finally(() => setBusy(false));
    if (where === "inside") return router.push("/");
    if (where === "offered") return;
    flushSync(() => setOutside(true));
    steps.current?.focus();
  }
  return (
    <>
      <Button onClick={join} disabled={busy}>
        {t(viewer ? "alreadyIn" : "join")}
      </Button>
      {outside && (
        <div className="-mx-4">
          <PiBrowserSteps ref={steps} title={t("onlyPi")} last={t("onlyPi3")} url={url} />
        </div>
      )}
    </>
  );
}
