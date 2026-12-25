import { useTranslations } from "next-intl";
import { BusyLine } from "./lines";

/** The first thing people see in Pi, while the app itself is still loading. */
export function Splash() {
  const t = useTranslations("Common");
  return (
    <div role="status" className="page flex max-w-lg flex-1 flex-col justify-center gap-3.5 py-10">
      <p className="display text-4xl">Amanah</p>
      <BusyLine />
      <span className="sr-only">{t("working")}</span>
    </div>
  );
}
