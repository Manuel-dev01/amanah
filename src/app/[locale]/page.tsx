import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { HomeSignedIn } from "@/components/home-signed-in";
import { TrustRing } from "@/components/trust-ring";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export default function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = use(params);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <HomeSignedIn>
      <Landing />
    </HomeSignedIn>
  );
}

function Landing() {
  const t = useTranslations("Home");
  const trust = useTranslations("Trust");
  return (
    <div className="space-y-10">
      <section>
        <h1 className="text-4xl leading-[1.1] font-extrabold tracking-tight sm:text-5xl">
          {t("headline")}
        </h1>
        <p className="text-muted-foreground mt-4 text-lg">{t("intro")}</p>
        <div className="mt-6 grid gap-3">
          <Link href="/scan" className={buttonVariants({ size: "lg" })}>
            {t("scanToPay")}
          </Link>
          <Link href="/shield" className={buttonVariants({ size: "lg", variant: "secondary" })}>
            {t("checkMessage")}
          </Link>
        </div>
      </section>

      <section aria-labelledby="how">
        <figure className="bg-card rounded-xl p-5">
          <TrustRing
            username="A"
            people={37}
            label={trust("ringLabel", { count: 37 })}
            className="mx-auto w-full max-w-64"
          />
          <figcaption className="text-muted-foreground mt-3 text-center text-sm">
            {t("exampleCaption")}
          </figcaption>
        </figure>
        <h2 id="how" className="mt-8 text-2xl font-extrabold tracking-tight">
          {t("howTitle")}
        </h2>
        <ol className="mt-4 space-y-4">
          {(["how1", "how2", "how3"] as const).map((key, i) => (
            <li key={key} className="flex gap-4">
              <span aria-hidden className="text-primary w-6 shrink-0 text-xl font-extrabold">
                {i + 1}
              </span>
              <p>{t(key)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
