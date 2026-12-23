"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { usePersona } from "@/lib/client/persona";
import { Loading } from "./states";

/**
 * Shows its children to signed-in people only.
 *
 * Pi sign-in (session 1, step 5) replaces the message below with the real
 * button. Until then only a local test user gets through.
 */
export function SignInGate({ children }: { children: ReactNode }) {
  const t = useTranslations("SignIn");
  const persona = usePersona();
  if (persona === undefined) return <Loading />;
  if (persona) return <div key={persona}>{children}</div>;
  return (
    <section className="bg-card rounded-xl border p-5">
      <h2 className="text-lg font-bold">{t("title")}</h2>
      <p className="text-muted-foreground mt-1">{t("body")}</p>
    </section>
  );
}
