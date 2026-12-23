"use client";

import { useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useErrorText } from "@/lib/client/use-error-text";
import { Notice } from "./notice";
import { Button } from "./ui/button";

export function Loading() {
  const t = useTranslations("Common");
  return (
    <p role="status" className="text-muted-foreground py-8 text-center">
      {t("loading")}
    </p>
  );
}

export function Failed({ error, retry }: { error: unknown; retry?: () => void }) {
  const t = useTranslations("Common");
  const text = useErrorText();
  return (
    <Notice tone="danger" live className="space-y-3">
      <p>{text(error)}</p>
      {retry && (
        <Button variant="outline" onClick={retry}>
          {t("retry")}
        </Button>
      )}
    </Notice>
  );
}

const subscribeOnline = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};

export function OfflineBar() {
  const t = useTranslations("Common");
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div role="status" className="bg-foreground text-background px-4 py-2 text-sm">
      <span className="mx-auto flex max-w-xl items-center gap-2">
        <WifiOff className="size-4 shrink-0" aria-hidden />
        {t("offline")}
      </span>
    </div>
  );
}
