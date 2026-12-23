import { useTranslations } from "next-intl";
import { PI_NETWORK } from "@/lib/pi/network";

/** On every page while this deployment runs on Test Pi. */
export function TestStrip() {
  const t = useTranslations("Common");
  if (PI_NETWORK === "mainnet") return null;
  return <p className="bg-wash px-4 py-1 text-center text-xs font-semibold">{t("testVersion")}</p>;
}
