"use client";

import { useTranslations } from "next-intl";
import { publicOrigin, shareText } from "@/lib/client/share";
import { useToast } from "./copy-button";
import { Button } from "./ui/button";

/** Shares a short link that opens this trade's "Did it arrive?" for the buyer. */
export function AskBuyer({
  code,
  name,
  variant = "outline",
  className,
}: {
  code: string;
  name: string;
  variant?: "outline" | "link";
  className?: string;
}) {
  const t = useTranslations("Receive");
  const common = useTranslations("Common");
  const [toast, say] = useToast();
  return (
    <>
      <Button
        size="sm"
        variant={variant}
        className={className}
        onClick={() =>
          shareText(t("remindTitle"), t("remindText", { url: `${publicOrigin()}/t/${code}` })).then(
            (how) => how === "copied" && say(common("linkCopied")),
            () => say(common("copyFailed")),
          )
        }
      >
        <span className="min-w-0 break-words">{t("remind", { name })}</span>
      </Button>
      {toast}
    </>
  );
}
