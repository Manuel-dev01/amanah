import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "./ui/button";

export function Missing({ title, body }: { title: string; body?: string }) {
  const t = useTranslations("Errors");
  return (
    <section className="space-y-4 py-8">
      <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
      {body && <p className="text-muted-foreground">{body}</p>}
      <Link href="/" className={buttonVariants({ variant: "secondary" })}>
        {t("goHome")}
      </Link>
    </section>
  );
}
