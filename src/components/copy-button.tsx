"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/client/share";
import { Button } from "./ui/button";

/** Turns blue once copied, and stays so: it marks which steps are done. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useTranslations("Common");
  const [copied, setCopied] = useState<string | null>(null);
  const done = copied === text;
  const [toast, say] = useToast();
  return (
    <>
      <Button
        size="sm"
        variant={done ? "default" : "outline"}
        className={cn("min-w-23 shrink-0 px-2.5", !done && "bg-wash border-wash")}
        aria-label={done ? undefined : `${t("copy")}: ${label}`}
        onClick={() =>
          copyText(text).then(
            () => setCopied(text),
            () => {
              setCopied(null);
              say(t("copyFailed"));
            },
          )
        }
      >
        <span aria-live="polite">{done ? t("copied") : t("copy")}</span>
      </Button>
      {toast}
    </>
  );
}

/** A short word at the bottom of the screen that goes away by itself. */
export function useToast(): [React.ReactNode, (text: string) => void] {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!text) return;
    const timer = setTimeout(() => setText(""), 1800 + text.length * 50);
    return () => clearTimeout(timer);
  }, [text]);
  return [
    <div
      key="toast"
      role="status"
      className={cn(
        "bg-ink fixed inset-x-4 bottom-24 z-20 mx-auto max-w-md rounded-lg px-4 py-3 text-sm font-semibold text-white",
        !text && "sr-only",
      )}
    >
      {text}
    </div>,
    setText,
  ];
}
