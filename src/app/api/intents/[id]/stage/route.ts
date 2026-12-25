import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { isIntentId } from "@/lib/intents/codes";
import { getIntent, noteBuyerStage } from "@/lib/intents/service";

const body = z.object({ stage: z.enum(["seen", "paying"]) });

/** The buyer's phone says where they are, so the seller isn't left guessing. */
export const POST = handle(
  async (request: Request, ctx: RouteContext<"/api/intents/[id]/stage">) => {
    const { id } = await ctx.params;
    await enforceLimit(`intent-stage:${clientIp(request)}`, 300, 60);
    const { stage } = await readJson(request, body);
    const db = await getDb();
    const intent = isIntentId(id) ? await getIntent(db, id) : null;
    if (!intent) throw new ApiError("not_found", "request_not_found");
    await noteBuyerStage(db, intent, await getViewer(request), stage);
    return Response.json({ ok: true });
  },
);
