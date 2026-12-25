import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { isPositiveAmount, normalizeAmount } from "@/lib/money";
import { isPro } from "@/lib/payments/pro";
import { runRules, verdictFromRules } from "@/lib/shield/rules";

const { listings, users } = schema;

/** Everyone can list a few things. Pro is for people who run a shop. */
export const FREE_LISTINGS = 3;
export const PRO_LISTINGS = 50;

export const listingLimit = (seller: User, now = new Date()) =>
  isPro(seller, now) ? PRO_LISTINGS : FREE_LISTINGS;

export interface MyListings {
  items: ListingView[];
  limit: number;
}

export interface ListingView {
  id: string;
  title: string;
  description: string;
  price: string;
  hasPhoto: boolean;
}

const columns = {
  id: listings.id,
  title: listings.title,
  description: listings.description,
  price: listings.price,
  hasPhoto: sql<boolean>`${listings.photo} is not null`,
};

export async function listingsOf(db: Db, sellerId: string): Promise<ListingView[]> {
  const rows = await db
    .select(columns)
    .from(listings)
    .where(eq(listings.sellerId, sellerId))
    .orderBy(desc(listings.createdAt));
  return rows.map((row) => ({ ...row, price: normalizeAmount(row.price) }));
}

/** What the seller's own screen needs. */
export const myListings = async (db: Db, seller: User): Promise<MyListings> => ({
  items: await listingsOf(db, seller.id),
  limit: listingLimit(seller),
});

export async function createListing(
  db: Db,
  seller: User,
  input: {
    /** Made by the phone, so that trying again can't publish it twice. */
    id?: string;
    title: string;
    description: string;
    price: string;
    photo?: string | null;
  },
  now = new Date(),
) {
  if (!isPositiveAmount(input.price)) throw new ApiError("invalid_request", "invalid_amount");
  // A listing carrying a known scam pattern would borrow our good name.
  if (verdictFromRules(runRules(`${input.title}\n${input.description}`)) === "likely_scam") {
    throw new ApiError("invalid_request", "listing_blocked");
  }
  const limit = listingLimit(seller, now);
  await db.transaction(async (tx) => {
    // Lock the seller, so two quick taps can't both pass the limit.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, seller.id)).for("update");
    if (input.id) {
      const [done] = await tx
        .select({ sellerId: listings.sellerId })
        .from(listings)
        .where(eq(listings.id, input.id));
      if (done?.sellerId === seller.id) return;
      if (done) throw new ApiError("invalid_request", "invalid_id");
    }
    const [{ count }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(listings)
      .where(eq(listings.sellerId, seller.id));
    if (count >= limit) throw new ApiError("conflict", "listing_limit");
    await tx.insert(listings).values({
      id: input.id,
      sellerId: seller.id,
      title: input.title,
      description: input.description,
      price: normalizeAmount(input.price),
      photo: input.photo ?? null,
      createdAt: now,
    });
  });
}

export async function deleteListing(db: Db, seller: User, id: string) {
  const [gone] = await db
    .delete(listings)
    .where(and(eq(listings.id, id), eq(listings.sellerId, seller.id)))
    .returning({ id: listings.id });
  if (!gone) throw new ApiError("not_found", "listing_not_found");
}

export async function listingPhoto(db: Db, id: string): Promise<Buffer | null> {
  const [row] = await db
    .select({ photo: listings.photo })
    .from(listings)
    .where(eq(listings.id, id))
    .limit(1);
  return row?.photo ? Buffer.from(row.photo, "base64") : null;
}
