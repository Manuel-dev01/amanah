import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { EXAMPLES, type Example } from "@/lib/examples";
import { Icon } from "../icons";

/** Stays in view, so no part of a made-up record can pass for a real one. */
export function ExampleStrip() {
  const t = useTranslations("Examples");
  return (
    <p className="bg-ink sticky top-0 z-10 px-4 py-2.5 text-center text-sm font-bold text-white">
      {t("strip")}
    </p>
  );
}

export function ExampleLinks({ except }: { except?: Example }) {
  const t = useTranslations("Examples");
  return (
    <ul className="max-w-lg border-b">
      {EXAMPLES.filter((one) => one !== except).map((one) => (
        <li key={one}>
          <Link
            href={`/examples/${one}`}
            className="flex min-h-14 w-full items-center gap-2.5 border-t py-3.5"
          >
            <span className="min-w-0 flex-1">
              <b className="display block text-2xl leading-tight">{t(`${one}.title`)}</b>
              <span className="block">{t(`${one}.short`)}</span>
            </span>
            <Icon name="next" className="size-6" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ExamplePage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <>
      <ExampleStrip />
      <article className="page flex flex-1 flex-col gap-9 pt-2.5 pb-10 break-words">
        <Link href="/" className="display -mb-5 flex min-h-12 items-center self-start text-2xl">
          Amanah
        </Link>
        <header className="flex flex-col gap-2.5">
          <h1 className="text-[clamp(2.25rem,6vw,4rem)] leading-[1.08] text-balance break-words hyphens-auto">
            {title}
          </h1>
          <p className="max-w-[40em] text-lg text-pretty">{intro}</p>
        </header>
        {children}
      </article>
    </>
  );
}
