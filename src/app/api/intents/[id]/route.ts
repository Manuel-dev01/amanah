import { ApiError, handle } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";
import { isIntentId } from "@/lib/intents/codes";
import { refreshIntent, viewIntent } from "@/lib/intents/view";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/intents/[id]">) => {
  const { id } = await ctx.params;
  if (!isIntentId(id)) throw new ApiError("not_found", "request_not_found");
  await enforceLimit(`intent-view:${clientIp(request)}`, 120, 60);
  const db = await getDb();
  const intent = await refreshIntent(db, id);
  if (!intent) throw new ApiError("not_found", "request_not_found");
  return Response.json(await viewIntent(db, intent), {
    headers: { "cache-control": "no-store" },
  });
});
