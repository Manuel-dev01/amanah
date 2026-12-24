import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { refreshRenewal, renewalOf } from "@/lib/payments/renewal";

/** After someone starts, extends or stops it in their wallet: asks the blockchain. */
export const POST = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  await enforceLimit(`renewal:${viewer.id}`, 30, 600);
  const { extended } = await readJson(request, z.object({ extended: z.boolean().optional() }));
  const db = await getDb();
  await refreshRenewal(db, viewer, { extended });
  return Response.json({ renewal: await renewalOf(db, viewer) });
});
