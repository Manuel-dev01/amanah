import { useTranslations } from "next-intl";
import { DevBar } from "../dev-bar";

export function Landing() {
  const t = useTranslations("Start");
  return (
    <div className="landing page py-10">
      <h1 className="text-4xl">{t("title1")}</h1>
      <DevBar />
    </div>
  );
}
