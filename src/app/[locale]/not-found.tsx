import { useTranslations } from "next-intl";
import { Missing } from "@/components/missing";

export default function NotFound() {
  const t = useTranslations("Errors");
  return <Missing title={t("notFoundTitle")} />;
}
