"use client";

import { useTranslations } from "next-intl";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { setPersona, usePersona } from "@/lib/client/persona";

/** Seeded by `npm run db:seed`. */
export const DEMO_USERS = ["amina_stores", "tunde_buys", "linh_shop", "new_pioneer", "no_wallet"];

export function DevBar() {
  const t = useTranslations("SignIn");
  const persona = usePersona();
  if (!devPersonasEnabled()) return null;
  return (
    <label
      data-dev-bar
      className="border-line flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2 text-sm"
    >
      {t("personaLabel")}
      <select
        className="border-line min-h-12 max-w-full rounded-md border bg-white px-2"
        value={persona ?? ""}
        onChange={(event) => setPersona(event.target.value || null)}
      >
        <option value="">{t("signedOut")}</option>
        {DEMO_USERS.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </label>
  );
}
