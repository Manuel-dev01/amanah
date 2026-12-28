import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { tradeDetail } from "@/lib/trades/service";
import { allowCheck } from "@/lib/trust/open-sales";

const body = z.object({ allow: z.boolean() });

/** Whether other people may look this buyer's payment up on the blockchain. */
export const PUT = handle(async (request: Request, ctx: RouteContext<"/api/trades/[id]/check">) => {
  const viewer = await requireViewer(request);
  const id = z.uuid().parse((await ctx.params).id);
  const { allow } = await readJson(request, body);
  const db = await getDb();
  await allowCheck(db, id, viewer, allow);
  return Response.json(await tradeDetail(db, id, viewer));
});
