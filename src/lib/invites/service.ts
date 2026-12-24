import "server-only";
import { and, count, eq, isNull, sql } from "drizzle-orm";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { addProDays } from "@/lib/payments/pro";
import { INVITE_DAYS, MAX_REWARDS, type InviteStatus } from "./terms";

/**
 * Who brought whom. It earns days of Pro and never touches a trust record:
 * only paid trades do that.
 */
const { invites, users } = schema;
type Tx = Pick<Db, "select" | "insert" | "update">;

/** Only called for someone's very first sign-in. An unknown name is ignored. */
export async function noteInvite(tx: Tx, invitee: User, invitedBy: string) {
  const [inviter] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(sql`lower(${users.username})`, invitedBy.toLowerCase()), isNull(users.deletedAt)))
    .limit(1);
  if (!inviter || inviter.id === invitee.id) return;
  await tx
    .insert(invites)
    .values({ inviteeId: invitee.id, inviterId: inviter.id })
    .onConflictDoNothing();
}

/** Runs with the first wallet someone connects, which costs them a payment. */
export async function rewardInvite(tx: Tx, inviteeId: string, now: Date) {
  const [invite] = await tx
    .update(invites)
    .set({ connectedAt: now })
    .where(and(eq(invites.inviteeId, inviteeId), isNull(invites.connectedAt)))
    .returning();
  if (!invite) return;
  await addProDays(tx, inviteeId, INVITE_DAYS, now);

  // Locked, so that two people connecting at once can't both be the tenth.
  await tx.select({ id: users.id }).from(users).where(eq(users.id, invite.inviterId)).for("update");
  if ((await rewards(tx, invite.inviterId)) >= MAX_REWARDS) return;
  await addProDays(tx, invite.inviterId, INVITE_DAYS, now);
  await tx.update(invites).set({ rewarded: true }).where(eq(invites.inviteeId, inviteeId));
}

async function rewards(tx: Tx, inviterId: string) {
  const [row] = await tx
    .select({ count: count() })
    .from(invites)
    .where(and(eq(invites.inviterId, inviterId), eq(invites.rewarded, true)));
  return row.count;
}

/** Totals only: who joined is between them and Amanah. */
export async function inviteStatus(db: Db, user: User): Promise<InviteStatus> {
  const [row] = await db
    .select({
      joined: count(),
      connected: count(invites.connectedAt),
      rewarded: sql<number>`count(*) filter (where ${invites.rewarded})`.mapWith(Number),
    })
    .from(invites)
    .where(eq(invites.inviterId, user.id));
  return { joined: row.joined, connected: row.connected, days: row.rewarded * INVITE_DAYS };
}
