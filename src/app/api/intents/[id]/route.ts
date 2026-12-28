import { ApiError, handle } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getViewer, requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { isIntentId } from "@/lib/intents/codes";
import { notifySoon } from "@/lib/notifications";
import { closeIntent, getIntent, keepForLink } from "@/lib/intents/service";
import { refreshIntent, viewIntent } from "@/lib/intents/view";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/intents/[id]">) => {
  const { id } = await ctx.params;
  if (!isIntentId(id)) throw new ApiError("not_found", "request_not_found");
  // Many people can share one address, so the tight limit is per request.
  const ip = clientIp(request);
  await enforceLimit(`intent-view:${ip}`, 600, 60);
  await enforceLimit(`intent-view:${ip}:${id}`, 120, 60);
  const db = await getDb();
  const intent = await refreshIntent(db, id);
  if (!intent) throw new ApiError("not_found", "request_not_found");
  if (intent.status === "paid") notifySoon(db);
  return Response.json(await viewIntent(db, intent, { viewer: await getViewer(request) }), {
    headers: { "cache-control": "no-store" },
  });
});

/** "Send as link" on the seller's screen: it then lasts for days. */
export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/intents/[id]">) => {
  const viewer = await requireViewer(request);
  const { id } = await ctx.params;
  const db = await getDb();
  const intent = isIntentId(id) ? await getIntent(db, id) : null;
  if (!intent) throw new ApiError("not_found", "request_not_found");
  const kept = await keepForLink(db, intent, viewer);
  return Response.json(await viewIntent(db, kept, { viewer }));
});

/** "Cancel" on the seller's screen. */
export const DELETE = handle(async (request: Request, ctx: RouteContext<"/api/intents/[id]">) => {
  const viewer = await requireViewer(request);
  const { id } = await ctx.params;
  const db = await getDb();
  const intent = isIntentId(id) ? await getIntent(db, id) : null;
  if (!intent) throw new ApiError("not_found", "request_not_found");
  await closeIntent(db, intent, viewer);
  return Response.json({ closed: true });
});
