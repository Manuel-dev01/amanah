import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { createListing } from "@/lib/listings/service";
import { findUserByUsername } from "@/lib/trust/service";

/**
 * Puts something small on sale from one of Amanah's own people, so that anyone
 * can try the whole app alone. Marks them as team: their sales and purchases
 * then never count on a record. Only for someone who will really hand it over.
 */
async function main() {
  const [username, title, price] = process.argv.slice(2);
  if (!username || !title || !price) {
    throw new Error('Usage: npm run team:item -- <Pi username> "<what it is>" <price in Pi>');
  }
  const db = await getDb();
  const user = await findUserByUsername(db, username);
  if (!user) throw new Error(`Nobody called ${username} has signed in yet.`);
  if (!user.recordPublicAt) throw new Error(`${username} has to make their record public first.`);
  if (!user.walletAddress && !user.payoutAddress) throw new Error(`${username} has no wallet yet.`);
  const { users } = schema;
  await db.update(users).set({ isTeam: true }).where(eq(users.id, user.id));
  await createListing(db, user, { title, description: "", price });
  console.log(`${username} is marked as team and sells "${title}" for ${price} Pi.`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
