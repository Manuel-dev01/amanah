import { useTranslations } from "next-intl";
import type { PublicTrust } from "@/lib/trust/service";

/** The one-sentence explanation behind every score, in the reader's language. */
export function TrustSentence({ trust }: { trust: PublicTrust }) {
  const t = useTranslations("Trust");
  if (trust.settledTrades === 0) return <>{t("empty")}</>;
  const values = {
    trades: trust.settledTrades,
    people: trust.independentCounterparties,
    cities: trust.cities,
    days: trust.daysActive,
  };
  return <>{trust.cities > 0 ? t("sentenceCities", values) : t("sentence", values)}</>;
}

export function ProblemLine({ problems }: { problems: number }) {
  const t = useTranslations("Trust");
  return (
    <p className={problems > 0 ? "text-destructive font-semibold" : "text-muted-foreground"}>
      {t("problems", { count: problems })}
    </p>
  );
}
