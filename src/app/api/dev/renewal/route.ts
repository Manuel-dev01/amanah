import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { refreshRenewal, renewalOf } from "@/lib/payments/renewal";

const MONTH = 2_629_746;

/** Local development only: a pretend subscription contract for test users. */
export const POST = handle(async (request: Request) => {
  if (!devPersonasEnabled()) throw new ApiError("not_found");
  const viewer = await requireViewer(request);
  const { action } = await readJson(
    request,
    z.object({ action: z.enum(["start", "extend", "stop", "lastMonth"]) }),
  );
  const db = await getDb();
  const now = new Date();
  const seconds = Math.floor(now.getTime() / 1000);
  const months = action === "stop" || action === "lastMonth" ? 0n : 5n;
  await refreshRenewal(db, viewer, {
    extended: action === "extend",
    now,
    ask: async (method) =>
      method === "get_sub_reservation"
        ? months * 10_000_000n
        : [
            {
              sub_id: 7n,
              service_id: 0n,
              subscriber: viewer.walletAddress,
              price: 10_000_000n,
              auto_renew: action !== "stop",
              service_end_ts: BigInt(seconds + MONTH),
              trial_end_ts: 0n,
              created_at: BigInt(seconds),
            },
          ],
  });
  return Response.json({ renewal: await renewalOf(db, viewer) });
});
