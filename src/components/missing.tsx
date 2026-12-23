import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Screen } from "./frame";
import { LineDrawing } from "./lines";
import { buttonVariants } from "./ui/button";

export function Missing({ title, body }: { title: string; body?: string }) {
  const t = useTranslations("Common");
  return (
    <Screen
      title=""
      className="justify-center"
      actions={
        <Link href="/" className={buttonVariants()}>
          {t("toHome")}
        </Link>
      }
    >
      <LineDrawing shape="broken" />
      <h1 className="text-3xl">{title}</h1>
      {body && <p className="text-lg">{body}</p>}
    </Screen>
  );
}
