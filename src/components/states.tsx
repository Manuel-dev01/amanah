"use client";

import { useTranslations } from "next-intl";
import { useErrorText } from "@/lib/client/use-error-text";
import { useOnline } from "@/lib/client/use-online";
import { Link } from "@/i18n/navigation";
import { Icon } from "./icons";
import { BusyLine, LineDrawing } from "./lines";
import { Button, buttonVariants } from "./ui/button";

const column = "mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-3.5 px-4 py-10";

/** Something is on its way. Says what, so the wait makes sense. */
export function Loading({ title, body }: { title?: string; body?: string }) {
  const t = useTranslations("Common");
  return (
    <div role="status" className={column}>
      <BusyLine />
      <h1 className="text-3xl">{title ?? t("working")}</h1>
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
    <div role="alert" className={column}>
      <LineDrawing shape="broken" />
      <h1 className="text-3xl">{title ?? t("Errors.pageTitle")}</h1>
      <p>{text(error)}</p>
      {retry && <Button onClick={retry}>{t("Common.retry")}</Button>}
      <Link
        href="/"
        className={buttonVariants(retry ? { variant: "link", size: "sm" } : undefined)}
      >
        {t("Common.toHome")}
      </Link>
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
