"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { rowClass } from "./frame";

export function Switch({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const t = useTranslations("Settings");
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={rowClass("min-h-16 flex-wrap justify-end text-base")}
    >
      <span className="min-w-0 flex-1 basis-40 break-words">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="text-soft block text-sm">{hint}</span>}
      </span>
      <span aria-hidden className="text-sm font-bold">
        {on ? t("on") : t("off")}
      </span>
      <span
        aria-hidden
        className={cn(
          "border-line flex h-8 w-13.5 shrink-0 items-center rounded-full border-3 p-0.5",
          on ? "bg-line justify-end" : "bg-white",
        )}
      >
        <span className={cn("size-5 rounded-full", on ? "bg-white" : "bg-line")} />
      </span>
    </button>
  );
}
