import { BadgeCheck, CircleDashed } from "lucide-react";
import { useTranslations } from "next-intl";

export function VerifiedBadge({ verified }: { verified: boolean }) {
  const t = useTranslations("Common");
  const Icon = verified ? BadgeCheck : CircleDashed;
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
        verified ? "text-primary" : "text-muted-foreground"
      }`}
    >
      <Icon className="size-4.5" aria-hidden />
      {verified ? t("verified") : t("unverified")}
    </span>
  );
}
