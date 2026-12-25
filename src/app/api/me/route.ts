import { after } from "next/server";
import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { withinLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { checkIntents, openRequests, recentTrades, watchableIntents } from "@/lib/intents/service";
import { notificationsEnabled, notifySoon } from "@/lib/notifications";
import { renewalOf } from "@/lib/payments/renewal";
import { publicTrust } from "@/lib/trust/service";
import { deleteUser, updateSettings } from "@/lib/users/service";
import { walletStatus } from "@/lib/payments/service";

export interface MySettings {
  city: string | null;
  /** Null while this deployment doesn't send any. */
  notify: { payments: boolean; problems: boolean } | null;
}

const settingsOf = (
  user: Pick<User, "city" | "notifyPayments" | "notifyProblems">,
): MySettings => ({
  city: user.city,
  notify: notificationsEnabled()
    ? { payments: user.notifyPayments, problems: user.notifyProblems }
    : null,
});

/** How long the home page waits for the blockchain before showing what we know. */
const CHAIN_WAIT_MS = 2500;

export const GET = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const db = await getDb();
  // Catches payments that arrived after the seller closed the QR screen.
  if (await withinLimit(`me-watch:${viewer.id}`, 1, 10)) {
    const check = watchableIntents(db, { sellerId: viewer.id })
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
  return Response.json({
    trust,
    trades,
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
});

export const PATCH = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const changes = await readJson(request, Changes);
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
