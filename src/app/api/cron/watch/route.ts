import { requireCron } from "@/lib/api/cron";
import { handle } from "@/lib/api/errors";
import { forgetOldLimits } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";
import { checkIntents, watchableIntents } from "@/lib/intents/service";
import { deliverNotifications, notificationsEnabled } from "@/lib/notifications";
import { repairPayments } from "@/lib/payments/repair";
import { forgetOldReasons } from "@/lib/shield/service";
import { checkGiveBacks } from "@/lib/trades/give-back";
import { mediateWaiting } from "@/lib/trades/mediator";
import { remindBuyers } from "@/lib/trades/reminders";
import { recomputeAll, recomputeRanks } from "@/lib/trust/service";
import { checkTrails } from "@/lib/trust/trails";

export const maxDuration = 300;

/**
 * Everything that shouldn't depend on someone having the app open. Vercel Cron
 * sends the bearer secret. Each step stands alone: one that fails is reported,
 * and the ones after it still run.
 */
export const GET = handle(async (request: Request) => {
  requireCron(request);
  const db = await getDb();
  const problems: string[] = [];
  const attempt = async <T>(what: string, work: () => Promise<T>): Promise<T | null> => {
    try {
      return await work();
    } catch (error) {
      console.error(`[watch] ${what} failed`, error);
      problems.push(what);
      return null;
    }
  };
  const within = (seconds: number) => Date.now() + seconds * 1000;

  const checked = await attempt("payments", async () => {
    const open = await watchableIntents(db, { limit: 10_000 });
    const { settled, ...rest } = await checkIntents(db, open, undefined, {
      atOnce: 4,
      until: within(80),
    });
    return { requests: open.length, settled: settled.length, ...rest };
  });
  const repaired = await attempt("repairs", () => repairPayments(db, { until: within(30) }));
  const mediated = await attempt("mediator", () => mediateWaiting(db));
  const givenBack = await attempt("Pi given back", () => checkGiveBacks(db, { until: within(30) }));
  const trails = await attempt("returned Pi", () => checkTrails(db, { until: within(60) }));
  const recomputed = await attempt("records", () => recomputeAll(db, new Date(), within(50)));
  const ranked = await attempt("ranks", () => recomputeRanks(db));
  await attempt("old limits", () => forgetOldLimits(db));
  await attempt("old reasons", () => forgetOldReasons(db));
  const reminded = await attempt("reminders", async () =>
    notificationsEnabled() ? remindBuyers(db) : 0,
  );
  const notified = await attempt("notifications", async () =>
    notificationsEnabled() ? deliverNotifications(db) : 0,
  );
  return Response.json(
    {
      checked,
      repaired,
      mediated,
      givenBack,
      trails,
      recomputed,
      ranked,
      reminded,
      notified,
      problems,
    },
    { status: problems.length > 0 ? 500 : 200 },
  );
});
