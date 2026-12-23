import { z } from "zod";
import { ApiError, handle } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { tradeDetail } from "@/lib/trades/service";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/trades/[id]">) => {
  const viewer = await requireViewer(request);
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError("not_found", "trade_not_found");
  return Response.json(await tradeDetail(await getDb(), id.data, viewer));
});
