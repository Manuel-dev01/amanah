"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import type { IntentView } from "@/lib/intents/view";
import { isPositiveAmount } from "@/lib/money";
import type { PublicTrust } from "@/lib/trust/service";
import { AmountField, ItemField } from "./amount-fields";
import { Screen } from "./frame";
import { Notice } from "./notice";
import { PersonHead } from "./record";
import { Button } from "./ui/button";

/** A buyer starts the payment themselves, from someone's trust page. */
export function PaySellerForm({
  seller,
  preset,
}: {
  seller: PublicTrust;
  preset?: { amount: string; item: string };
}) {
  const t = useTranslations("Pay");
  const receive = useTranslations("Receive");
  const trust = useTranslations("Trust");
  const errorText = useErrorText();
  const router = useRouter();
  const [amount, setAmount] = useState(preset?.amount ?? "");
  const [item, setItem] = useState(preset?.item ?? "");
  const [error, setError] = useState<string | null>(null);
  const [wrongItem, setWrongItem] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setWrongItem(false);
    if (!amount.trim()) return setError(receive("amountFirst"));
    if (!isPositiveAmount(amount)) return setError(receive("invalidAmount"));
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<IntentView>("/api/intents", {
        method: "POST",
        json: { amount, item, seller: seller.username },
      });
      router.push(`/i/${id}`);
    } catch (failure) {
      setWrongItem(failure instanceof ApiFailure && failure.reason === "item_banned");
      setError(errorText(failure));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col">
      <Screen
        heading
        title={t("payTitle", { name: seller.username })}
        actions={
          <>
            {seller.canBePaid ? (
              <p className="text-soft text-sm">{t("createIntro")}</p>
            ) : (
              <Notice className="font-semibold">
                {trust("cantPayYet", { name: seller.username })}
              </Notice>
            )}
            <Button type="submit" disabled={busy || !seller.canBePaid}>
              {t("continue")}
            </Button>
          </>
        }
      >
        <PersonHead trust={seller} />
        <AmountField
          value={amount}
          onChange={(value) => {
            setError(null);
            setAmount(value);
          }}
          error={wrongItem ? null : error}
        />
        <div className="flex flex-col gap-2">
          <ItemField
            value={item}
            onChange={(value) => {
              setError(null);
              setItem(value);
            }}
            error={wrongItem ? error : null}
          />
        </div>
      </Screen>
    </form>
  );
}
