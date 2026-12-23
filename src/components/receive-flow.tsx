"use client";

import { useState, type FormEvent } from "react";
import { CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { useErrorText } from "@/lib/client/use-error-text";
import { useIntent } from "@/lib/client/use-intent";
import type { IntentView } from "@/lib/intents/view";
import { isPositiveAmount } from "@/lib/money";
import { AmountFields } from "./amount-fields";
import { Notice } from "./notice";
import { QrCode } from "./qr-code";
import { TrustRing } from "./trust-ring";
import { Button, buttonVariants } from "./ui/button";

export function ReceiveFlow() {
  const [intent, setIntent] = useState<IntentView | null>(null);
  return intent ? (
    <ShowCode key={intent.id} initial={intent} onAgain={() => setIntent(null)} />
  ) : (
    <NewRequest onCreated={setIntent} />
  );
}

function NewRequest({ onCreated }: { onCreated: (intent: IntentView) => void }) {
  const t = useTranslations("Receive");
  const errorText = useErrorText();
  const [amount, setAmount] = useState("");
  const [item, setItem] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!isPositiveAmount(amount)) return setError(t("invalidAmount"));
    setBusy(true);
    setError(null);
    try {
      onCreated(await api<IntentView>("/api/intents", { method: "POST", json: { amount, item } }));
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <AmountFields
        amount={amount}
        item={item}
        onAmount={setAmount}
        onItem={setItem}
        error={error}
      />
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {t("submit")}
      </Button>
    </form>
  );
}

function ShowCode({ initial, onAgain }: { initial: IntentView; onAgain: () => void }) {
  const t = useTranslations("Receive");
  const common = useTranslations("Common");
  const trust = useTranslations("Trust");
  const intent = useIntent(initial);
  const origin = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;

  if (intent.status === "paid") {
    const people = intent.seller.independentCounterparties;
    return (
      <section role="status" className="space-y-5 text-center">
        <TrustRing
          username={intent.seller.username}
          people={people}
          label={trust("ringLabel", { count: people })}
          className="mx-auto w-full max-w-60"
          animateLast={people > initial.seller.independentCounterparties}
        />
        <h2 className="text-primary flex items-center justify-center gap-2 text-3xl font-extrabold">
          <CircleCheck className="size-8" aria-hidden />
          {t("paid")}
        </h2>
        <p className="text-lg">{t("paidBody", { amount: intent.amount })}</p>
        <div className="grid gap-3">
          <Button size="lg" onClick={onAgain}>
            {t("again")}
          </Button>
          <Link href="/" className={buttonVariants({ variant: "secondary" })}>
            {t("done")}
          </Link>
        </div>
      </section>
    );
  }

  if (intent.status === "expired") {
    return (
      <section className="space-y-4">
        <Notice tone="caution" live>
          <h2 className="font-bold">{t("expired")}</h2>
          <p>{t("expiredBody")}</p>
        </Notice>
        <Button size="lg" className="w-full" onClick={onAgain}>
          {t("again")}
        </Button>
      </section>
    );
  }

  return (
    <section className="space-y-5 text-center">
      <div>
        <p className="text-4xl font-extrabold tracking-tight tabular-nums">
          {common("pi", { amount: intent.amount })}
        </p>
        {intent.item && <p className="mt-1 text-lg break-words">{intent.item}</p>}
      </div>
      <div className="bg-card rounded-xl p-4">
        <p className="mb-3 font-semibold">{t("scanMe")}</p>
        <QrCode value={`${origin}/i/${intent.id}`} label={t("qrAlt", { amount: intent.amount })} />
        <p className="text-muted-foreground mt-4 text-sm">{t("orCode")}</p>
        <p className="font-mono text-2xl font-bold tracking-wider">{intent.memo}</p>
      </div>
      {intent.underpaidAmount && (
        <Notice tone="caution" live>
          {t("underpaid", { received: intent.underpaidAmount, asked: intent.amount })}
        </Notice>
      )}
      <p role="status" className="text-muted-foreground">
        {t("waiting")}
      </p>
      <Button variant="ghost" onClick={onAgain}>
        {t("again")}
      </Button>
    </section>
  );
}
