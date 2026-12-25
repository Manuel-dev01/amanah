import "server-only";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { piPayments, type PiPayments } from "@/lib/pi/payments";
import { hasPiApiKey } from "@/lib/pi/platform";
import { resumePayment } from "./service";

const { users, proPayments, walletLinks } = schema;

/** By then the phone has had its chance to finish it. */
const QUIET_MS = 15 * 60_000;
const GIVE_UP_MS = 14 * 86_400_000;

/**
 * Finishes payments to Amanah that stopped halfway, say because the phone lost
 * its connection after the Pi had left. Pi's record says whether it was paid:
 * then the person gets what they bought, and otherwise it's closed.
 */
export async function repairPayments(
  db: Db,
  { pi, now = new Date(), until = Infinity }: { pi?: PiPayments; now?: Date; until?: number } = {},
): Promise<number> {
  if (!pi && !hasPiApiKey()) return 0;
  const fresh = new Date(now.getTime() - GIVE_UP_MS);
  const quiet = new Date(now.getTime() - QUIET_MS);

  const months = await db
    .select({ user: users, id: proPayments.piPaymentId })
    .from(proPayments)
    .innerJoin(users, eq(users.id, proPayments.userId))
    .where(
      and(
        eq(proPayments.status, "started"),
        isNull(users.deletedAt),
        gt(proPayments.createdAt, fresh),
        lt(proPayments.createdAt, quiet),
      ),
    )
    .orderBy(sql`random()`)
    .limit(50);
  const wallets = await db
    .select({ user: users, id: walletLinks.piPaymentId })
    .from(walletLinks)
    .innerJoin(users, eq(users.id, walletLinks.userId))
    .where(
      and(
        isNull(walletLinks.linkedAt),
        isNull(users.deletedAt),
        // Whoever has a wallet by now must not have it changed behind their back.
        isNull(users.walletAddress),
        gt(walletLinks.createdAt, fresh),
        lt(walletLinks.createdAt, quiet),
      ),
    )
    .orderBy(sql`random()`)
    .limit(50);

  let finished = 0;
  const finish = async (user: User, id: string, close: () => Promise<unknown>) => {
    try {
      if (await resumePayment(db, user, id, pi ?? piPayments, now)) finished++;
      else await close();
    } catch (error) {
      // Cancelled, or never a payment we asked for: nothing more to do with it.
      if (error instanceof ApiError && error.reason === "payment_not_accepted") await close();
      else console.warn(`[pay] payment ${id} is still unfinished`, error);
    }
  };
  for (const { user, id } of months) {
    if (Date.now() >= until) break;
    await finish(user, id, () =>
      db
        .update(proPayments)
        .set({ status: "abandoned" })
        .where(and(eq(proPayments.piPaymentId, id), eq(proPayments.status, "started"))),
    );
  }
  for (const { user, id } of wallets) {
    if (Date.now() >= until) break;
    await finish(user, id, () =>
      db
        .delete(walletLinks)
        .where(and(eq(walletLinks.piPaymentId, id), isNull(walletLinks.linkedAt))),
    );
  }
  return finished;
}
