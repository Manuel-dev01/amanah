"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import type { IntentView } from "@/lib/intents/view";
import { isPositiveAmount } from "@/lib/money";
import { AmountFields } from "./amount-fields";
import { Button } from "./ui/button";

/** A buyer starts the payment themselves, from someone's trust page. */
export function PaySellerForm({
  seller,
  preset,
}: {
  seller: string;
  preset?: { amount: string; item: string };
}) {
  const t = useTranslations("Pay");
  const receive = useTranslations("Receive");
  const errorText = useErrorText();
  const router = useRouter();
  const [amount, setAmount] = useState(preset?.amount ?? "");
  const [item, setItem] = useState(preset?.item ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!isPositiveAmount(amount)) return setError(receive("invalidAmount"));
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<IntentView>("/api/intents", {
        method: "POST",
        json: { amount, item, seller },
      });
      router.push(`/i/${id}`);
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <p className="text-muted-foreground">{t("createIntro")}</p>
      <AmountFields
        amount={amount}
        item={item}
        onAmount={setAmount}
        onItem={setItem}
        error={error}
      />
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {t("continue")}
      </Button>
    </form>
  );
}
