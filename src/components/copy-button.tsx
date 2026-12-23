"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { insidePiHost, piReady, withTimeout } from "@/lib/pi/sdk";
import { Button } from "./ui/button";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    // Embedded frames often block the clipboard. Pi Browser has its own way in.
    if (!insidePiHost()) throw error;
    const pi = await piReady(5000);
    await withTimeout("Copy", pi.copyText(text), 5000);
  }
}

export function CopyButton({
  text,
  label,
  className,
}: {
  text: string;
  /** What is being copied, for screen readers. Shown when `className` is set. */
  label?: string;
  className?: string;
}) {
  const t = useTranslations("Common");
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      className={className}
      aria-label={label && !copied ? `${t("copy")}: ${label}` : undefined}
      onClick={() =>
        copy(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          },
          () => setCopied(false),
        )
      }
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
    </Button>
  );
}
