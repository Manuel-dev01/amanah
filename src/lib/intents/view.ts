import "server-only";
import { eq } from "drizzle-orm";
import { withinLimit } from "@/lib/api/rate-limit";
import { schema, type Db } from "@/lib/db";
import type { Intent } from "@/lib/db/schema";
import { normalizeAmount } from "@/lib/money";
import { publicTrust, type PublicTrust } from "@/lib/trust/service";
import { memoFor } from "./codes";
import { checkIntents, effectiveStatus, getIntent } from "./service";

/** What anyone holding the QR code may see. */
export interface IntentView {
  id: string;
  status: Intent["status"];
  amount: string;
  item: string | null;
  memo: string;
  sellerWallet: string;
  underpaidAmount: string | null;
  expiresAt: string;
  seller: PublicTrust;
}

export async function viewIntent(db: Db, intent: Intent, now = new Date()): Promise<IntentView> {
  const [seller] = await db.select().from(schema.users).where(eq(schema.users.id, intent.sellerId));
  return {
    id: intent.id,
    status: effectiveStatus(intent, now),
    amount: normalizeAmount(intent.amount),
    item: intent.item,
    memo: memoFor(intent.shortCode),
    sellerWallet: intent.sellerWallet,
    underpaidAmount: intent.underpaidAmount ? normalizeAmount(intent.underpaidAmount) : null,
    expiresAt: intent.expiresAt.toISOString(),
    seller: await publicTrust(db, seller, now),
  };
}

/**
 * Looks at the chain when someone is watching an unpaid request, at most once
 * every three seconds per request however many people poll. This is what makes
 * settlement feel instant without a server that runs around the clock.
 */
export async function refreshIntent(db: Db, id: string): Promise<Intent | null> {
  const intent = await getIntent(db, id);
  if (!intent || intent.status === "paid" || intent.status === "cancelled") return intent;
  if (await withinLimit(`check:${id}`, 1, 3)) {
    await checkIntents(db, [intent]);
    return getIntent(db, id);
  }
  return intent;
}
