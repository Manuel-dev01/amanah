import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Locale } from "@/i18n/routing";
import { getDb, schema } from "@/lib/db";
import { generalPicture, picture } from "@/lib/general-picture";
import { isIntentId } from "@/lib/intents/codes";
import { getIntent } from "@/lib/intents/service";
import { findItem } from "@/lib/listings/service";
import { normalizeAmount } from "@/lib/money";
import { PI_NETWORK } from "@/lib/pi/network";
import { usernameAt } from "@/lib/shops/service";
import { publicTrust } from "@/lib/trust/service";
import { loadTrust } from "@/lib/trust/public-page";

/**
 * What a link shows in a chat before anyone opens it. Our own pages use these,
 * and PiNet asks for the same through /pinet/meta.
 */
type Preview = Metadata & { title?: string; description?: string };

const cardOf = (username: string, locale: Locale) =>
  picture(`/api/card/${encodeURIComponent(username)}?locale=${locale}`, 1080, 1080);

export async function trustPreview(locale: Locale, username: string): Promise<Preview> {
  const trust = await loadTrust(username);
  const t = await getTranslations({ locale, namespace: "Trust" });
  const common = await getTranslations({ locale, namespace: "Common" });
  if (!trust) return { title: t("notFound"), robots: { index: false }, ...generalPicture(locale) };
  const title = t("metaTitle", { name: trust.username });
  if (trust.hidden) return { title, robots: { index: false }, ...generalPicture(locale) };
  return {
    title,
    description:
      t("people", { count: trust.independentCounterparties }) +
      (PI_NETWORK === "testnet" ? `. ${common("testVersion")}.` : ""),
    ...cardOf(trust.username, locale),
  };
}

export async function invitePreview(locale: Locale, username: string): Promise<Preview> {
  const t = await getTranslations({ locale, namespace: "Invite" });
  const trust = await loadTrust(username);
  if (!trust) return { robots: { index: false }, ...generalPicture(locale) };
  return {
    title: t("joinTitle", { name: trust.username }),
    description: t("joinBody"),
    robots: { index: false },
    ...(trust.hidden ? generalPicture(locale) : cardOf(trust.username, locale)),
  };
}

/** One thing for sale, or null when it's gone or its seller keeps their record private. */
export const loadItem = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  const db = await getDb();
  const found = await findItem(db, id);
  if (!found || found.item.hidden || !found.seller.recordPublicAt) return null;
  return { item: found.item, trust: await publicTrust(db, found.seller) };
});

export async function itemPreview(locale: Locale, id: string): Promise<Preview> {
  const found = await loadItem(id);
  if (!found) return { robots: { index: false }, ...generalPicture(locale) };
  const [t, common] = await Promise.all([
    getTranslations({ locale, namespace: "Trust" }),
    getTranslations({ locale, namespace: "Common" }),
  ]);
  const { item, trust } = found;
  return {
    title: `${item.title}, ${common("pi", { amount: item.price })}`,
    description: `${trust.username}. ${
      trust.settledTrades ? t("people", { count: trust.independentCounterparties }) : t("newTitle")
    }`,
    // Sellers write these themselves, so they stay out of search engines.
    robots: { index: false },
    ...picture(`/api/post/${id}?locale=${locale}`, 1080, 1080),
  };
}

export async function requestPreview(locale: Locale, id: string): Promise<Preview> {
  const db = await getDb();
  const intent = isIntentId(id) ? await getIntent(db, id) : null;
  if (!intent) return { robots: { index: false }, ...generalPicture(locale) };
  const t = await getTranslations({ locale, namespace: "Pay" });
  const [seller] = await db
    .select({ username: schema.users.username, shown: schema.users.recordPublicAt })
    .from(schema.users)
    .where(eq(schema.users.id, intent.sellerId));
  return {
    title: t("linkTitle", { name: seller.username, amount: normalizeAmount(intent.amount) }),
    description: t("linkBody", { name: seller.username }),
    robots: { index: false },
    ...(seller.shown ? cardOf(seller.username, locale) : generalPicture(locale)),
  };
}

/** The preview for any address on the site, without its language. */
export async function previewOf(locale: Locale, path: string[]): Promise<Preview> {
  const [page, id, more] = path;
  if (id && !more) {
    if (page === "u") return trustPreview(locale, id);
    if (page === "join") return invitePreview(locale, id);
    if (page === "l") return itemPreview(locale, id);
    if (page === "i") return requestPreview(locale, id);
    if (page === "s") {
      const username = await usernameAt(await getDb(), id);
      if (username) return trustPreview(locale, username);
    }
  }
  return generalPicture(locale);
}
