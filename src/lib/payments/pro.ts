import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { PI_NETWORK } from "@/lib/pi/network";
import type { Handler } from "./service";
import { PRO_DAYS } from "./terms";

/**
 * Amanah Pro: tools for people who run a shop. It never touches the trust
 * record, because a record that can be bought is worth nothing.
 */
const { users, proPayments } = schema;

export const isPro = (user: Pick<User, "proUntil">, now = new Date()) =>
  user.proUntil !== null && user.proUntil > now;

/** Free days, added to the end of what someone already has. */
export async function addProDays(tx: Pick<Db, "update">, userId: string, days: number, now: Date) {
  const start = sql`greatest(${users.proUntil}, ${now.toISOString()}::timestamptz)`;
  await tx
    .update(users)
    .set({ proUntil: sql`${start} + make_interval(days => ${days}::int)` })
    .where(and(eq(users.id, userId), isNull(users.deletedAt)));
}

export const proPayment: Handler = {
  async remember(db, user, payment) {
    await db
      .insert(proPayments)
      .values({
        userId: user.id,
        piPaymentId: payment.identifier,
        amount: String(payment.amount),
        status: "started",
        network: PI_NETWORK,
      })
      .onConflictDoNothing();
  },
  async settle(db, user, payment, txid, now) {
    const { identifier: id, created_at: paidAt } = payment;
    const until = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(users)
        .where(and(eq(users.id, user.id), isNull(users.deletedAt)))
        .for("update");
      if (!current) throw new ApiError("unauthorized", "sign_in_required");
      const [row] = await tx.select().from(proPayments).where(eq(proPayments.piPaymentId, id));
      if (row?.status === "granted" && current.proUntil) return current.proUntil;

      // Counted from the payment, so an old one sent again after "Delete my
      // data" can't buy the same month twice. Paying early adds to the end.
      const start = Math.max(
        current.proUntil?.getTime() ?? 0,
        Math.min(paidAt?.getTime() ?? now.getTime(), now.getTime()),
      );
      const proUntil = new Date(start + PRO_DAYS * 86_400_000);
      await tx.update(users).set({ proUntil }).where(eq(users.id, user.id));
      await tx
        .update(proPayments)
        .set({ status: "granted", txid })
        .where(eq(proPayments.piPaymentId, id));
      return proUntil;
    });
    return { kind: "pro_month", proUntil: until.toISOString() };
  },
};
