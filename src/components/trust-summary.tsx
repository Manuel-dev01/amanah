import type { PublicTrust } from "@/lib/trust/service";
import { useTranslations } from "next-intl";
import { VerifiedBadge } from "./badges";
import { TrustRing } from "./trust-ring";
import { ProblemLine, TrustSentence } from "./trust-sentence";

/** Compact record, shown to a buyer right before they pay. */
export function TrustSummary({ trust }: { trust: PublicTrust }) {
  const t = useTranslations("Trust");
  return (
    <div className="flex items-center gap-4">
      <TrustRing
        username={trust.username}
        people={trust.independentCounterparties}
        label={t("ringLabel", { count: trust.independentCounterparties })}
        className="size-28 shrink-0"
      />
      <div className="min-w-0 space-y-1">
        <p className="text-lg font-bold break-words">{trust.username}</p>
        <VerifiedBadge verified={trust.verified} />
        <p className="text-sm">
          <TrustSentence trust={trust} />
        </p>
        {trust.settledTrades > 0 && (
          <div className="text-sm">
            <ProblemLine problems={trust.problems} />
          </div>
        )}
      </div>
    </div>
  );
}
