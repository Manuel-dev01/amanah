import "server-only";
import { and, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { isPositiveAmount, normalizeAmount } from "@/lib/money";
import { isPro } from "@/lib/payments/pro";
import { findBanned } from "./banned";
import { runRules, verdictFromRules } from "@/lib/shield/rules";

const { listings, listingReports, users } = schema;

/** Everyone can list a few things. Pro is for people who run a shop. */
export const FREE_LISTINGS = 3;
export const PRO_LISTINGS = 50;

export const listingLimit = (seller: User, now = new Date()) =>
  isPro(seller, now) ? PRO_LISTINGS : FREE_LISTINGS;

export interface MyListings {
  items: ListingView[];
  limit: number;
  /** Whether anyone else can see them yet. */
  isPublic: boolean;
}

export interface ListingView {
  id: string;
  title: string;
  description: string;
  price: string;
  hasPhoto: boolean;
  /** Taken off the public page after reports. Only the seller still sees it. */
  hidden: boolean;
}

const columns = {
  id: listings.id,
  title: listings.title,
  description: listings.description,
  price: listings.price,
  hasPhoto: sql<boolean>`${listings.photo} is not null`,
  hidden: sql<boolean>`${listings.hiddenAt} is not null`,
};

export async function listingsOf(
  db: Db,
  sellerId: string,
  { all = false }: { all?: boolean } = {},
): Promise<ListingView[]> {
  const rows = await db
    .select(columns)
    .from(listings)
    .where(and(eq(listings.sellerId, sellerId), all ? undefined : isNull(listings.hiddenAt)))
    .orderBy(desc(listings.createdAt));
  return rows.map((row) => ({ ...row, price: normalizeAmount(row.price) }));
}

/** One item and who sells it, hidden or not: the caller decides who may see it. */
export async function findItem(
  db: Db,
  id: string,
): Promise<{ item: ListingView; seller: User } | null> {
  const [row] = await db
    .select({ item: columns, seller: users })
    .from(listings)
    .innerJoin(users, eq(users.id, listings.sellerId))
    .where(and(eq(listings.id, id), isNull(users.deletedAt)));
  return row ? { ...row, item: { ...row.item, price: normalizeAmount(row.item.price) } } : null;
}

/** What the seller's own screen needs. */
export const myListings = async (db: Db, seller: User): Promise<MyListings> => ({
  items: await listingsOf(db, seller.id, { all: true }),
  limit: listingLimit(seller),
  isPublic: seller.recordPublicAt !== null,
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
  if (findBanned(`${input.title}\n${input.description}`)) {
    throw new ApiError("invalid_request", "item_banned");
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

export interface TeamItem {
  id: string;
  seller: string;
  title: string;
  price: string;
}

/** The newest thing our own people sell, for trying the app out. Null when there's none. */
export async function teamItem(db: Db): Promise<TeamItem | null> {
  const [item] = await db
    .select({
      id: listings.id,
      seller: users.username,
      title: listings.title,
      price: listings.price,
    })
    .from(listings)
    .innerJoin(users, eq(users.id, listings.sellerId))
    .where(
      and(
        eq(users.isTeam, true),
        isNull(users.deletedAt),
        isNotNull(users.recordPublicAt),
        or(isNotNull(users.walletAddress), isNotNull(users.payoutAddress)),
        isNull(listings.hiddenAt),
      ),
    )
    .orderBy(desc(listings.createdAt))
    .limit(1);
  return item ? { ...item, price: normalizeAmount(item.price) } : null;
}

type ReportReason = (typeof schema.listingReportReason.enumValues)[number];
/** So many different people with a linked wallet, and it's hidden until we've looked. */
export const REPORTS_TO_HIDE = 3;

export async function reportListing(
  db: Db,
  reporter: User,
  id: string,
  reason: ReportReason,
  now = new Date(),
) {
  const [listing] = await db.select().from(listings).where(eq(listings.id, id));
  if (!listing) throw new ApiError("not_found", "listing_not_found");
  if (listing.sellerId === reporter.id) throw new ApiError("conflict", "own_request");
  await db
    .insert(listingReports)
    .values({ listingId: id, reporterId: reporter.id, reason })
    .onConflictDoUpdate({
      target: [listingReports.listingId, listingReports.reporterId],
      set: { reason },
    });
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(listingReports)
    .innerJoin(users, eq(users.id, listingReports.reporterId))
    .where(and(eq(listingReports.listingId, id), isNotNull(users.verifiedAt)));
  if (count >= REPORTS_TO_HIDE) {
    await db
      .update(listings)
      .set({ hiddenAt: now })
      .where(and(eq(listings.id, id), isNull(listings.hiddenAt)));
  }
}

export async function listingPhoto(db: Db, id: string): Promise<Buffer | null> {
  const [row] = await db
    .select({ photo: listings.photo })
    .from(listings)
    .where(eq(listings.id, id))
    .limit(1);
  return row?.photo ? Buffer.from(row.photo, "base64") : null;
}
