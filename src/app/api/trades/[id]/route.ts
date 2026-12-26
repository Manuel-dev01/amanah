import { z } from "zod";
import { ApiError, handle } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { shortCodeFromMemo } from "@/lib/intents/codes";
import { tradeDetail, tradeIdFor } from "@/lib/trades/service";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/trades/[id]">) => {
  const viewer = await requireViewer(request);
  const { id } = await ctx.params;
  const db = await getDb();
  // Links people send carry the short code. Only the two of them can open it.
  const code = shortCodeFromMemo(`AMN${id}`);
  const tradeId = z.uuid().safeParse(id).data ?? (code && (await tradeIdFor(db, code)));
  if (!tradeId) throw new ApiError("not_found", "trade_not_found");
  return Response.json(await tradeDetail(db, tradeId, viewer));
});
