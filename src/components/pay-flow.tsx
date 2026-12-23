"use client";

import { useState } from "react";
import { CircleCheck, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { authenticateWithPi } from "@/lib/client/pi-sign-in";
import { useViewer } from "@/lib/client/session";
import { useErrorText } from "@/lib/client/use-error-text";
import { useIntent } from "@/lib/client/use-intent";
import type { IntentView } from "@/lib/intents/view";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { signedXdrFrom } from "@/lib/pi/signed-xdr";
import { CopyButton } from "./copy-button";
import { Notice } from "./notice";
import { TrustRing } from "./trust-ring";
import { TrustSummary } from "./trust-summary";
import { Button, buttonVariants } from "./ui/button";

/** Off until spike S1 shows Pi Wallet signs app-built payments. */
const PATH_A = process.env.NEXT_PUBLIC_PAY_PATH_A === "1";

export function PayFlow({ initial }: { initial: IntentView }) {
  const t = useTranslations("Pay");
  const common = useTranslations("Common");
  const trust = useTranslations("Trust");
  const intent = useIntent(initial);
  const name = intent.seller.username;

  if (intent.status === "paid") {
    const people = intent.seller.independentCounterparties;
    return (
      <section role="status" className="space-y-5 text-center">
        <TrustRing
          username={name}
          people={people}
          label={trust("ringLabel", { count: people })}
          className="mx-auto w-full max-w-60"
          animateLast={people > initial.seller.independentCounterparties}
        />
        <h1 className="text-primary flex items-center justify-center gap-2 text-3xl font-extrabold">
          <CircleCheck className="size-8 shrink-0" aria-hidden />
          {t("paid")}
        </h1>
        <p className="text-lg">{t("paidBody", { amount: intent.amount, name })}</p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-muted-foreground">{t("asks", { name })}</h1>
        <p className="text-5xl font-extrabold tracking-tight tabular-nums">
          {common("pi", { amount: intent.amount })}
        </p>
        {intent.item && <p className="mt-1 text-lg break-words">{intent.item}</p>}
      </section>
      <section className="bg-card rounded-xl p-4">
        <TrustSummary trust={intent.seller} />
      </section>
      {intent.status === "open" ? (
        <OpenRequest intent={intent} />
      ) : (
        <Notice tone="caution" live>
          <h2 className="font-bold">{t("expired")}</h2>
          <p>{t("expiredBody", { name })}</p>
        </Notice>
      )}
    </div>
  );
}

function OpenRequest({ intent }: { intent: IntentView }) {
  const t = useTranslations("Pay");
  const common = useTranslations("Common");
  const name = intent.seller.username;
  return (
    <>
      <Link
        href={`/shield?with=${encodeURIComponent(name)}`}
        className={buttonVariants({ variant: "secondary", className: "w-full" })}
      >
        <ShieldCheck aria-hidden />
        {t("check")}
      </Link>
      <Notice tone="caution">{t("final")}</Notice>
      {intent.underpaidAmount && (
        <Notice tone="caution" live>
          {t("underpaid", { received: intent.underpaidAmount, asked: intent.amount, name })}
        </Notice>
      )}
      {PATH_A && <WalletButton id={intent.id} />}
      <section className="space-y-4">
        <h2 className="text-xl font-extrabold tracking-tight">{t("manualTitle")}</h2>
        <p>{t("manualIntro", { name })}</p>
        <dl className="bg-card divide-y rounded-xl">
          <Detail label={t("stepAmount")} copy={intent.amount}>
            <span className="text-xl font-bold tabular-nums">
              {common("pi", { amount: intent.amount })}
            </span>
          </Detail>
          <Detail label={t("stepAddress")} copy={intent.sellerWallet}>
            <span className="font-mono text-sm break-all">{intent.sellerWallet}</span>
          </Detail>
          <Detail label={t("stepMemo")} copy={intent.memo}>
            <span className="font-mono text-xl font-bold">{intent.memo}</span>
          </Detail>
        </dl>
        <p className="font-semibold">{t("memoWarning")}</p>
        <p role="status" className="text-muted-foreground text-center">
          {t("watching")}
        </p>
      </section>
    </>
  );
}

function Detail({
  label,
  copy,
  children,
}: {
  label: string;
  copy: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <dt className="text-muted-foreground text-sm">{label}</dt>
        <dd>{children}</dd>
      </div>
      <CopyButton text={copy} label={label} />
    </div>
  );
}

/** Path A: we build the payment, the buyer signs it in their own wallet. */
function WalletButton({ id }: { id: string }) {
  const t = useTranslations("Pay");
  const errorText = useErrorText();
  const viewer = useViewer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      if (!insidePiHost()) throw new ApiFailure(0, "generic");
      const pi = await piReady();
      await authenticateWithPi();
      const { xdr } = await api<{ xdr: string }>(`/api/intents/${id}/xdr`, { method: "POST" });
      const signed = signedXdrFrom(await pi.Wallet.signTransaction(xdr));
      if (!signed) throw new Error("Pi Wallet returned no signed transaction");
      await pi.Wallet.submitTransaction(signed);
      // Nothing is marked paid here. The chain watcher decides that.
    } catch (failure) {
      console.warn("[pay]", failure);
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  if (!viewer) return null;
  return (
    <div className="space-y-3">
      <Button size="lg" className="w-full" onClick={pay} disabled={busy}>
        {busy ? t("walletBusy") : t("wallet")}
      </Button>
      {error && (
        <Notice tone="danger" live>
          {error}
        </Notice>
      )}
    </div>
  );
}
