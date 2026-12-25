import { createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { memoFor, newIntentId, newShortCode } from "@/lib/intents/codes";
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
  ) => {
    const shortCode = newShortCode();
    const settledAt = new Date(now - daysAgo * DAY);
    const id = newIntentId();
    await db.insert(schema.intents).values({
      id,
      shortCode,
      network: "testnet",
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
        network: "testnet",
        buyerId: buyer.id,
        buyerWallet: buyer.walletAddress!,
        sellerId: seller.id,
        amount,
        txHash: sha(id).toString("hex"),
        memo: memoFor(shortCode),
        settledAt,
        bothVerified: Boolean(buyer.verifiedAt && seller.verifiedAt),
      })
      .returning();
    return created;
  };

  const amina = await addUser("amina_stores", { city: "Lagos" });
  const tunde = await addUser("tunde_buys", { city: "Ibadan" });
  const linh = await addUser("linh_shop", { city: "Hanoi", locale: "vi" });
  await addUser("new_pioneer", {
    verifiedAt: null,
    createdAt: new Date(now - DAY),
  });
  await addUser("no_wallet", {
    walletAddress: null,
    verifiedAt: null,
    createdAt: new Date(now),
  });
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
    const sale = await trade(buyer, amina, 1 + i * 1.8, `${5 + ((i * 7) % 20)}`, i);
    if (i % 3 === 0) {
      await db
        .insert(schema.ratings)
        .values({ tradeId: sale.id, raterId: buyer.id, value: "good" });
    }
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
  for (let i = 0; i < 5; i++) await trade(buyers[i], amina, 3 + i * 5, "8", i + 2);
  for (let i = 5; i < 11; i++) await trade(buyers[i], linh, 2 + i, "12.5", i);
  // Buyers also shop with each other, so this isn't one closed group.
  for (let i = 0; i < 15; i++) await trade(buyers[i], buyers[i + 7], 10 + i, "4", i);

  await createListing(db, amina, {
    title: "Brown leather sandals",
    description: "Handmade in Lagos. Sizes 40 to 44, pick yours when you message me.",
    price: "12",
  });
  await createListing(db, amina, {
    title: "Ankara fabric, 6 yards",
    description: "Cotton, blue and yellow print.",
    price: "18.5",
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

  for (const user of [amina, linh, ...buyers]) await recomputeTrust(db, user.id);
  // A pretend fingerprint, so the check shows up. It says "doesn't match", because
  // the real blockchain knows nothing about these people.
  await anchorRecords(db, null, new Date(), undefined, async () => ({
    contract: anchorContract()!,
    number: 0,
    txid: "demo",
  }));
  console.log("Seeded. Test users: amina_stores, tunde_buys, linh_shop, new_pioneer, no_wallet");
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
