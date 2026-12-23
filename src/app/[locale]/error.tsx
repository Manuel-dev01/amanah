"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  const t = useTranslations();
  useEffect(() => console.error(error), [error]);
  return (
    <section className="space-y-4 py-8" role="alert">
      <h1 className="text-3xl font-extrabold tracking-tight">{t("Errors.pageTitle")}</h1>
      <p className="text-muted-foreground">{t("Errors.generic")}</p>
      <Button onClick={reset}>{t("Common.retry")}</Button>
    </section>
  );
}
