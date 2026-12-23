"use client";

import { useTranslations } from "next-intl";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

export function AmountFields({
  amount,
  item,
  onAmount,
  onItem,
  error,
}: {
  amount: string;
  item: string;
  onAmount: (value: string) => void;
  onItem: (value: string) => void;
  error: string | null;
}) {
  const t = useTranslations("Receive");
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="amount">{t("amount")}</Label>
        <Input
          id="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={amount}
          // Many phone keyboards here only offer a comma for decimals.
          onChange={(event) => onAmount(event.target.value.replace(",", "."))}
          aria-invalid={error !== null}
          aria-describedby={error ? "amount-error" : undefined}
          className="min-h-16 text-3xl font-extrabold tabular-nums"
        />
        {error && (
          <p id="amount-error" role="alert" className="text-destructive font-semibold">
            {error}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="item">{t("item")}</Label>
        <Input
          id="item"
          maxLength={80}
          autoComplete="off"
          value={item}
          onChange={(event) => onItem(event.target.value)}
          aria-describedby="item-hint"
        />
        <p id="item-hint" className="text-muted-foreground text-sm">
          {t("itemHint")}
        </p>
      </div>
    </>
  );
}
