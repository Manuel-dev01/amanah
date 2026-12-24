import { requireCron } from "@/lib/api/cron";
import { handle } from "@/lib/api/errors";
import { forgetOldLimits } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";
import { checkIntents, watchableIntents } from "@/lib/intents/service";
import { deliverNotifications, notificationsEnabled } from "@/lib/notifications";
import { mediateWaiting } from "@/lib/trades/mediator";
import { recomputeRanks } from "@/lib/trust/service";

export const maxDuration = 300;

/**
 * Everything that shouldn't depend on someone having the app open. Vercel Cron
 * sends the bearer secret.
 */
export const GET = handle(async (request: Request) => {
  requireCron(request);
  const db = await getDb();
  const open = await watchableIntents(db);
  const { settled, failedWallets } = await checkIntents(db, open);
  const mediated = await mediateWaiting(db);
  const ranked = await recomputeRanks(db);
  await forgetOldLimits(db);
  const notified = notificationsEnabled() ? await deliverNotifications(db) : 0;
  return Response.json({
    checked: open.length,
    settled: settled.length,
    failedWallets,
    mediated,
    ranked,
    notified,
  });
});
