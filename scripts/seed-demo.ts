import { createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { memoFor, newIntentId, newShortCode } from "@/lib/intents/codes";
import { PI_NETWORK } from "@/lib/pi/network";
import { createListing } from "@/lib/listings/service";
import { anchorContract, anchorRecords } from "@/lib/trust/anchor";
import { recomputeTrust } from "@/lib/trust/service";

/**
 * Fills the local database with made-up people and trades: npm run db:seed
 * Stop the dev server first, because the embedded database allows one process.
 */
const DAY = 86_400_000;
const CITIES = ["Lagos", "Ibadan", "Accra", "Hanoi", "Da Nang", "Jakarta"];
const ITEMS = ["Brown shoes", "Phone case", "2 kg of rice", "Haircut", "Ankara fabric", null];

const sha = (text: string) => createHash("sha256").update(text).digest();
const wallet = (name: string) => Keypair.fromRawEd25519Seed(sha(`demo ${name}`)).publicKey();

async function main() {
  if (process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is set. Made-up trust records never go into a shared database, only the local one.",
    );
  }
  const db = await getDb();
  await db.execute(
    sql`truncate table users, intents, scam_checks, api_keys, trust_anchors cascade`,
  );
  const now = Date.now();

  const addUser = async (
    username: string,
    over: Partial<typeof schema.users.$inferInsert> = {},
  ) => {
    const [user] = await db
      .insert(schema.users)
      .values({
        piUid: `demo-${username}`,
        username,
        walletAddress: wallet(username),
        verifiedAt: new Date(now - 90 * DAY),
        createdAt: new Date(now - 90 * DAY),
        recordPublicAt: new Date(now - 80 * DAY),
        ...over,
      })
      .returning();
    return user;
  };
  type Person = Awaited<ReturnType<typeof addUser>>;

  const trade = async (
    buyer: Person,
    seller: Person,
    daysAgo: number,
    amount: string,
    n: number,
    /** Most buyers say that it arrived. Some haven't answered yet. */
    arrived = true,
  ) => {
    const shortCode = newShortCode();
    const settledAt = new Date(now - daysAgo * DAY);
    const id = newIntentId();
    await db.insert(schema.intents).values({
      id,
      shortCode,
      network: PI_NETWORK,
      sellerId: seller.id,
      sellerWallet: seller.walletAddress!,
      amount,
      item: ITEMS[n % ITEMS.length],
      status: "paid",
      createdAt: new Date(settledAt.getTime() - 60_000),
      expiresAt: new Date(settledAt.getTime() + 3_600_000),
    });
    const [created] = await db
      .insert(schema.trades)
      .values({
        intentId: id,
        network: PI_NETWORK,
        buyerId: buyer.id,
        buyerWallet: buyer.walletAddress ?? wallet(buyer.username),
        sellerId: seller.id,
        amount,
        txHash: sha(id).toString("hex"),
        memo: memoFor(shortCode),
        settledAt,
        buyerLinked: buyer.walletAddress !== null,
        checkSalt: arrived && n % 3 > 0 ? sha(`salt ${id}`).toString("hex").slice(0, 32) : null,
      })
      .returning();
    if (arrived) {
      await db.insert(schema.ratings).values({
        tradeId: created.id,
        raterId: buyer.id,
        value: "good",
        praise: n % 2 ? null : n % 4 ? ["quick"] : ["described", "answers"],
      });
    }
    return created;
  };

  // Lets people check her record. Two in three of her buyers allow it too.
  const amina = await addUser("amina_stores", { city: "Lagos", checkableAt: new Date(now) });
  const tunde = await addUser("tunde_buys", { city: "Ibadan" });
  const linh = await addUser("linh_shop", { city: "Hanoi", locale: "vi" });
  await addUser("new_pioneer", {
    verifiedAt: null,
    createdAt: new Date(now - DAY),
  });
  await addUser("no_wallet", {
    walletAddress: null,
    verifiedAt: null,
    recordPublicAt: null,
    createdAt: new Date(now),
  });
  // Gets paid at an address they typed in, and keeps their record private.
  const typed = await addUser("kofi_typed", {
    walletAddress: null,
    verifiedAt: null,
    payoutAddress: wallet("kofi_typed"),
    recordPublicAt: null,
    city: "Accra",
  });
  const team = await addUser("amanah_team", { isTeam: true });
  const buyers = [tunde];
  for (let i = 1; i <= 22; i++) {
    buyers.push(
      await addUser(`demo_buyer_${i}`, {
        city: CITIES[i % CITIES.length],
        createdAt: new Date(now - (60 + i) * DAY),
      }),
    );
  }

  for (const [i, buyer] of buyers.entries()) {
    const arrived = i !== 1 && i % 6 !== 0;
    const sale = await trade(buyer, amina, 1 + i * 1.8, `${60 + ((i * 7) % 20) * 10}`, i, arrived);
    if (i === 1) {
      await db.insert(schema.disputes).values({
        tradeId: sale.id,
        openedBy: buyer.id,
        reason: "late",
        openerStatement:
          "The fabric came nine days late. I had to buy other cloth for the wedding.",
        createdAt: new Date(sale.settledAt.getTime() + DAY),
      });
    }
  }
  for (let i = 1; i <= 2; i++) {
    const guest = await addUser(`demo_guest_${i}`, { walletAddress: null, verifiedAt: null });
    await trade(guest, amina, 4 + i, "70", i);
  }
  for (let i = 0; i < 5; i++) await trade(buyers[i], amina, 3 + i * 5, "90", i + 2);
  for (let i = 5; i < 11; i++) await trade(buyers[i], linh, 2 + i, "125", i);
  // Buyers also shop with each other, so this isn't one closed group.
  for (let i = 0; i < 15; i++) await trade(buyers[i], buyers[i + 7], 10 + i, "45", i);

  await createListing(db, amina, {
    title: "Brown leather sandals",
    description: "Handmade in Lagos. Sizes 40 to 44, pick yours when you message me.",
    price: "160",
  });
  await createListing(db, amina, {
    title: "Ankara fabric, 6 yards",
    description: "Cotton, blue and yellow print.",
    price: "240",
  });

  await createListing(db, team, {
    title: "A thank-you from the team",
    description: "For trying out Amanah. It never counts on a record.",
    price: "0.1",
  });

  const tricks = [["passphrase", "urgency"], ["guaranteed_return"], ["fake_proof"], ["passphrase"]];
  for (let i = 0; i < 34; i++) {
    const verdict = i % 3 === 0 ? "safe" : i % 5 === 0 ? "caution" : "likely_scam";
    await db.insert(schema.scamChecks).values({
      userId: buyers[i % buyers.length].id,
      contentHash: sha(`check ${i}`).toString("hex"),
      verdict,
      reasons: [],
      tricks: verdict === "safe" ? [] : tricks[i % tricks.length],
      nextStep: "",
      model: "demo",
      createdAt: new Date(now - (i % 6) * DAY),
    });
  }

  for (const user of [amina, linh, typed, ...buyers]) await recomputeTrust(db, user.id);
  // A pretend fingerprint, so the check shows up. It says "doesn't match", because
  // the real blockchain knows nothing about these people.
  await anchorRecords(db, null, new Date(), undefined, async () => ({
    contract: anchorContract()!,
    number: 0,
    txid: "demo",
  }));
  console.log(
    "Seeded. Test users: amina_stores, tunde_buys, linh_shop, new_pioneer, no_wallet, kofi_typed",
  );
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
