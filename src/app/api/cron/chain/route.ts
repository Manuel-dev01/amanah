import { requireCron } from "@/lib/api/cron";
import { handle } from "@/lib/api/errors";
import { appSigner } from "@/lib/chain/soroban";
import { getDb } from "@/lib/db";
import { collectRenewals } from "@/lib/payments/renewal";
import { anchorRecords } from "@/lib/trust/anchor";

export const maxDuration = 300;

/**
 * Everything Amanah signs with its own wallet, once a day. One after the other,
 * because two transactions from one wallet at the same moment collide.
 */
export const GET = handle(async (request: Request) => {
  requireCron(request);
  const signer = appSigner();
  const db = await getDb();
  const problems: string[] = [];
  const attempt = async <T>(what: string, work: () => Promise<T>): Promise<T | null> => {
    try {
      return await work();
    } catch (error) {
      console.error(`[chain] ${what} failed`, error);
      problems.push(what);
      return null;
    }
  };
  const renewals = await attempt("renewals", () => collectRenewals(db, signer));
  const anchored = await attempt("records", () => anchorRecords(db, signer));
  return Response.json(
    { canSign: signer !== null, renewals, anchored, problems },
    { status: problems.length > 0 ? 500 : 200 },
  );
});
