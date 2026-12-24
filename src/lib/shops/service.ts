import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { isPro } from "@/lib/payments/pro";
import { addressProblem, plain } from "./address";

/**
 * A short address for a shop, such as /s/ada-fabrics. It opens the same record,
 * under the owner's Pi name. An address never moves to someone else, not even
 * when its owner leaves, so an old sign or QR code can't lead to a stranger.
 */
const { shopAddresses, users } = schema;
const CHANGE_DAYS = 30;

const retired = (address: string) => `gone:${createHash("sha256").update(address).digest("hex")}`;

export interface ShopAddress {
  address: string;
  /** Until then it can't be changed again. */
  changeAt: string | null;
}

export async function shopAddress(
  db: Pick<Db, "select">,
  user: User,
  now = new Date(),
): Promise<ShopAddress | null> {
  const [row] = await db
    .select()
    .from(shopAddresses)
    .where(eq(shopAddresses.userId, user.id))
    .orderBy(desc(shopAddresses.chosenAt))
    .limit(1);
  if (!row) return null;
  const changeAt = new Date(row.chosenAt.getTime() + CHANGE_DAYS * 86_400_000);
  return { address: row.address, changeAt: changeAt > now ? changeAt.toISOString() : null };
}

export async function chooseAddress(db: Db, user: User, wanted: string, now = new Date()) {
  if (!isPro(user, now)) throw new ApiError("forbidden", "pro_required");
  const address = wanted.trim().toLowerCase();
  const problem = addressProblem(address);
  if (problem) throw new ApiError("invalid_request", problem);
  await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for("update");
    const current = await shopAddress(tx, user, now);
    if (current?.address === address) return;
    if (current?.changeAt) throw new ApiError("conflict", "address_too_soon");

    // Someone else's Pi name would send that person's buyers here.
    const [namesake] = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          ne(users.id, user.id),
          isNull(users.deletedAt),
          sql`replace(translate(lower(regexp_replace(${users.username}, '[^a-zA-Z0-9]', '', 'g')), '01345', 'oieas'), 'l', 'i') = ${plain(address)}`,
        ),
      )
      .limit(1);
    const [left] = await tx
      .select({ address: shopAddresses.address })
      .from(shopAddresses)
      .where(eq(shopAddresses.address, retired(address)));
    if (namesake || left) throw new ApiError("conflict", "address_taken");

    const [saved] = await tx
      .insert(shopAddresses)
      .values({ address, userId: user.id, chosenAt: now })
      // Going back to an address they had before is fine.
      .onConflictDoUpdate({
        target: shopAddresses.address,
        set: { chosenAt: now },
        setWhere: eq(shopAddresses.userId, user.id),
      })
      .returning();
    if (!saved) throw new ApiError("conflict", "address_taken");
  });
}

/** Whose shop this is. Works after Pro ends too: links on signs must keep working. */
export async function usernameAt(db: Db, address: string): Promise<string | null> {
  const [row] = await db
    .select({ username: users.username })
    .from(shopAddresses)
    .innerJoin(users, eq(users.id, shopAddresses.userId))
    .where(and(eq(shopAddresses.address, address.toLowerCase()), isNull(users.deletedAt)))
    .limit(1);
  return row?.username ?? null;
}

/** For "Delete my data": unreadable from then on, and still never reused. */
export async function retireAddresses(tx: Pick<Db, "select" | "update">, userId: string) {
  const own = await tx.select().from(shopAddresses).where(eq(shopAddresses.userId, userId));
  for (const { address } of own) {
    await tx
      .update(shopAddresses)
      .set({ address: retired(address), userId: null })
      .where(eq(shopAddresses.address, address));
  }
}
