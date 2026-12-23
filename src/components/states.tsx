"use client";

import { useTranslations } from "next-intl";
import { useErrorText } from "@/lib/client/use-error-text";
import { useOnline } from "@/lib/client/use-online";
import { Icon } from "./icons";
import { BusyLine, LineDrawing } from "./lines";
import { Button } from "./ui/button";

/** Something is on its way. Says what, so the wait makes sense. */
export function Loading({ title, body }: { title?: string; body?: string }) {
  const t = useTranslations("Common");
  return (
    <div role="status" className="flex flex-1 flex-col justify-center gap-3.5 px-4 py-10">
      <BusyLine />
      <p className="display text-3xl">{title ?? t("working")}</p>
      {body && <p>{body}</p>}
    </div>
  );
}

export function Failed({
  error,
  title,
  retry,
}: {
  error: unknown;
  title?: string;
  retry?: () => void;
}) {
  const t = useTranslations();
  const text = useErrorText();
  return (
    <div role="alert" className="flex flex-1 flex-col justify-center gap-3.5 px-4 py-10">
      <LineDrawing shape="broken" />
      <h1 className="text-3xl">{title ?? t("Errors.pageTitle")}</h1>
      <p>{text(error)}</p>
      {retry && <Button onClick={retry}>{t("Common.retry")}</Button>}
    </div>
  );
}

export function OfflineBar() {
  const t = useTranslations("Common");
  if (useOnline()) return null;
  return (
    <div
      role="status"
      className="bg-ink flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white"
    >
      <Icon name="offline" />
      {t("offline")}
    </div>
  );
}
