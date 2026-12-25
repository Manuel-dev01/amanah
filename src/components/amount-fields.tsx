"use client";

import { useTranslations } from "next-intl";
import { ErrorLine } from "./notice";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

export function AmountField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error: string | null;
}) {
  const t = useTranslations("Receive");
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="amount">{t("howMuch")}</Label>
      <div className="border-line focus-within:outline-ink flex items-center rounded-2xl border-3 px-4 py-1 focus-within:outline-3 focus-within:outline-offset-2">
        <input
          id="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={value}
          // Many phone keyboards here only offer a comma for decimals.
          onChange={(event) => onChange(event.target.value.replace(",", "."))}
          aria-invalid={error !== null}
          aria-describedby={error ? "amount-error" : undefined}
          className="display placeholder:text-soft/50 w-full min-w-0 flex-1 bg-transparent text-5xl outline-none"
        />
        <span className="display text-4xl" aria-hidden>
          Pi
        </span>
      </div>
      {error && <ErrorLine id="amount-error">{error}</ErrorLine>}
    </div>
  );
}

export function ItemField({
  value,
  onChange,
  error = null,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
}) {
  const t = useTranslations("Receive");
  return (
    <>
      <Label htmlFor="item">{t("whatFor")}</Label>
      <Input
        id="item"
        maxLength={80}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== null}
        aria-describedby={error ? "item-error" : undefined}
        className="min-h-13 rounded-lg border-2 text-base font-medium"
      />
      {error && <ErrorLine id="item-error">{error}</ErrorLine>}
    </>
  );
}
