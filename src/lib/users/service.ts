import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, or, sql } from "drizzle-orm";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { GONE, walletMark } from "@/lib/users/gone";
import { retireAddresses } from "@/lib/shops/service";

const { users, intents, trades, ratings, disputes, trustScores, scamChecks, notifications } =
  schema;

export async function updateSettings(
  db: Db,
  user: User,
  changes: Partial<
    Pick<
      User,
      | "city"
      | "notifyPayments"
      | "notifyProblems"
      | "payoutAddress"
      | "recordPublicAt"
      | "checkableAt"
    >
  >,
) {
  await db.update(users).set(changes).where(eq(users.id, user.id));
}

/** Who this server has noted today, so that each request isn't another write. */
const noted = { day: "", ids: new Set<string>() };

/** Remembers that someone was here today. Only the day, never what they did. */
export async function noteVisit(db: Db, user: Pick<User, "id">, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  if (noted.day !== day) Object.assign(noted, { day, ids: new Set() });
  if (noted.ids.has(user.id)) return;
  // This runs after the answer, so the request may have deleted their data.
  await db.execute(sql`
    insert into visits (user_id, day)
    select id, ${day}::date from users where id = ${user.id} and deleted_at is null
    on conflict do nothing`);
  noted.ids.add(user.id);
}

/**
 * "Delete my data". The row stays as an anonymous node so that other people's
 * records don't change; everything that could identify the person goes. Only
 * `personKey` and a mark of each wallet they paid from stay, so neither the
 * person nor the wallet can come back as a second buyer.
 */
export async function deleteUser(db: Db, user: User, now = new Date()) {
  await db.transaction(async (tx) => {
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
    await tx.delete(schema.listings).where(eq(schema.listings.sellerId, user.id));
    await tx.delete(notifications).where(eq(notifications.userId, user.id));
    await tx.delete(schema.walletLinks).where(eq(schema.walletLinks.userId, user.id));
    await tx.delete(schema.proPayments).where(eq(schema.proPayments.userId, user.id));
    await tx.delete(schema.proRenewals).where(eq(schema.proRenewals.userId, user.id));
    await tx.delete(schema.trustProofs).where(eq(schema.trustProofs.userId, user.id));
    await retireAddresses(tx, user.id);
    await tx.delete(trustScores).where(eq(trustScores.userId, user.id));
    await tx
      .update(scamChecks)
      .set({ userId: null, reasons: [], nextStep: "" })
      .where(eq(scamChecks.userId, user.id));
    await tx
      .update(intents)
      .set({ status: "cancelled" })
      .where(and(eq(intents.sellerId, user.id), eq(intents.status, "open")));
    await tx
      .update(intents)
      .set({ sellerWallet: GONE, item: null })
      .where(eq(intents.sellerId, user.id));
    await tx.update(intents).set({ buyerId: null }).where(eq(intents.buyerId, user.id));
    await tx
      .update(intents)
      .set({ claimedBy: null, payerAddress: null })
      .where(eq(intents.claimedBy, user.id));
    await tx.delete(schema.visits).where(eq(schema.visits.userId, user.id));
    await tx.delete(schema.listingReports).where(eq(schema.listingReports.reporterId, user.id));
    await tx.update(intents).set({ creatorId: null }).where(eq(intents.creatorId, user.id));
    const paidFrom = await tx
      .selectDistinct({ wallet: trades.buyerWallet })
      .from(trades)
      .where(eq(trades.buyerId, user.id));
    for (const { wallet } of paidFrom) {
      if (wallet.startsWith(GONE)) continue;
      await tx
        .update(trades)
        .set({ buyerWallet: walletMark(wallet) })
        .where(and(eq(trades.buyerId, user.id), eq(trades.buyerWallet, wallet)));
    }
    await tx
      .update(trades)
      .set({ checkSalt: null })
      .where(or(eq(trades.buyerId, user.id), eq(trades.sellerId, user.id)));
    await tx.update(ratings).set({ note: null, praise: null }).where(eq(ratings.raterId, user.id));

    const own = await tx
      .select({ dispute: disputes })
      .from(disputes)
      .innerJoin(trades, eq(trades.id, disputes.tradeId))
      .where(or(eq(trades.sellerId, user.id), eq(trades.buyerId, user.id)));
    for (const { dispute } of own) {
      await tx
        .update(disputes)
        .set({
          // Written from what both of them said.
          aiSummary: null,
          ...(dispute.openedBy === user.id
            ? { openerStatement: GONE }
            : { responderStatement: dispute.responderStatement && GONE }),
        })
        .where(eq(disputes.id, dispute.id));
    }

    const anonymous = `${GONE}_${randomBytes(9).toString("hex")}`;
    await tx
      .update(users)
      .set({
        piUid: anonymous,
        username: anonymous,
        walletAddress: null,
        payoutAddress: null,
        recordPublicAt: null,
        checkableAt: null,
        returnWallet: null,
        locale: null,
        city: null,
        proUntil: null,
        deletedAt: now,
      })
      .where(eq(users.id, user.id));
  });
}
