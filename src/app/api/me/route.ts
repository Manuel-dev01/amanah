import { after } from "next/server";
import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { withinLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { checkIntents, openRequests, recentTrades, watchableIntents } from "@/lib/intents/service";
import { teamItem } from "@/lib/listings/service";
import { notificationsEnabled, notifySoon } from "@/lib/notifications";
import { renewalOf } from "@/lib/payments/renewal";
import { publicTrust } from "@/lib/trust/service";
import { deleteUser, updateSettings } from "@/lib/users/service";
import { walletStatus } from "@/lib/payments/service";

export interface MySettings {
  city: string | null;
  /** Null while this deployment doesn't send any. */
  notify: { payments: boolean; problems: boolean } | null;
  /** Anyone may see their record, not only people they ask for a payment. */
  recordPublic: boolean;
  /** Anyone may count it again and look payments up on the blockchain. */
  checkable: boolean;
}

const settingsOf = (
  user: Pick<User, "city" | "notifyPayments" | "notifyProblems" | "recordPublicAt" | "checkableAt">,
): MySettings => ({
  city: user.city,
  notify: notificationsEnabled()
    ? { payments: user.notifyPayments, problems: user.notifyProblems }
    : null,
  recordPublic: user.recordPublicAt !== null,
  checkable: user.checkableAt !== null,
});

/** How long the home page waits for the blockchain before showing what we know. */
const CHAIN_WAIT_MS = 2500;

export const GET = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const db = await getDb();
  // Catches payments that arrived after either of them closed the screen.
  if (await withinLimit(`me-watch:${viewer.id}`, 1, 10)) {
    const check = watchableIntents(db, { personId: viewer.id, limit: 100 })
      .then((open) => checkIntents(db, open))
      .then(({ settled }) => void (settled.length > 0 && notifySoon(db)))
      .catch((error) => console.error("[me] blockchain check failed", error));
    // A slow answer still gets used: the next visit shows it.
    after(() => check);
    await Promise.race([check, new Promise((done) => setTimeout(done, CHAIN_WAIT_MS))]);
  }
  const [trust, trades, open] = await Promise.all([
    publicTrust(db, viewer),
    recentTrades(db, viewer.id),
    openRequests(db, viewer),
  ]);
  // Only until they have traded once themselves.
  const tryItem = trades.length === 0 && !viewer.isTeam ? await teamItem(db) : null;
  return Response.json({
    trust,
    trades,
    tryItem,
    open,
    settings: settingsOf(viewer),
    wallet: walletStatus(viewer),
  });
});

const Changes = z.object({
  city: z
    .string()
    .trim()
    .max(60)
    .transform((city) => city || null)
    .optional(),
  notifyPayments: z.boolean().optional(),
  notifyProblems: z.boolean().optional(),
  recordPublic: z.boolean().optional(),
  checkable: z.boolean().optional(),
});

export const PATCH = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const { recordPublic, checkable, ...rest } = await readJson(request, Changes);
  if (recordPublic && viewer.returnWallet) throw new ApiError("conflict", "earlier_wallet_needed");
  const changes = {
    ...rest,
    ...(recordPublic !== undefined && {
      recordPublicAt: recordPublic ? (viewer.recordPublicAt ?? new Date()) : null,
    }),
    ...(checkable !== undefined && {
      checkableAt: checkable ? (viewer.checkableAt ?? new Date()) : null,
    }),
  };
  if (Object.values(changes).some((value) => value !== undefined)) {
    await updateSettings(await getDb(), viewer, changes);
  }
  return Response.json(settingsOf({ ...viewer, ...changes }));
});

export const DELETE = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const db = await getDb();
  // Deleting the account can't stop a contract that charges their wallet.
  const anyway = new URL(request.url).searchParams.get("anyway") === "1";
  if (!anyway && (await renewalOf(db, viewer))?.on) {
    throw new ApiError("conflict", "renewal_running");
  }
  await deleteUser(db, viewer);
  return Response.json({ deleted: true });
});
