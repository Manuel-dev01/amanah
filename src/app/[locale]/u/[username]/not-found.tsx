import { useTranslations } from "next-intl";
import { Missing } from "@/components/missing";

export default function NotFound() {
  const t = useTranslations("Trust");
  return <Missing title={t("notFound")} body={t("notFoundBody")} />;
}
