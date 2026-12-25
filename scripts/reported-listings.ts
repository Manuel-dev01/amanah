import { count, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/**
 * Things buyers reported: npm run reported
 * After looking at one: npm run reported -- show <id>, or remove <id>
 */
const { listings, listingReports, users } = schema;

async function main() {
  const [action, id] = process.argv.slice(2);
  const db = await getDb();
  if (action === "show" && id) {
    // Starts from nothing again, or the next report would hide it at once.
    await db.delete(listingReports).where(eq(listingReports.listingId, id));
    await db.update(listings).set({ hiddenAt: null }).where(eq(listings.id, id));
    return console.log("It is back on the seller's page.");
  }
  if (action === "remove" && id) {
    await db.delete(listings).where(eq(listings.id, id));
    return console.log("Removed.");
  }
  if (action) throw new Error("Use: npm run reported -- show <id>, or remove <id>");
  const rows = await db
    .select({
      id: listings.id,
      seller: users.username,
      title: listings.title,
      reason: listingReports.reason,
      reports: count(),
      hiddenAt: listings.hiddenAt,
    })
    .from(listingReports)
    .innerJoin(listings, eq(listings.id, listingReports.listingId))
    .innerJoin(users, eq(users.id, listings.sellerId))
    .groupBy(listings.id, users.username, listingReports.reason);
  if (rows.length === 0) return console.log("Nothing has been reported.");
  console.table(rows);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
