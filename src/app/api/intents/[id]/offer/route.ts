import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { isIntentId } from "@/lib/intents/codes";
import { answerOffer, getIntent } from "@/lib/intents/service";
import { viewIntent } from "@/lib/intents/view";
import { notifySoon } from "@/lib/notifications";
import { checkTrailsSoon } from "@/lib/trust/trails";

const Body = z.object({ txHash: z.string().max(100), theirs: z.boolean() });

/** The seller says whether a payment came from the buyer who claims it. */
export const PUT = handle(
  async (request: Request, ctx: RouteContext<"/api/intents/[id]/offer">) => {
    const viewer = await requireViewer(request);
    const { id } = await ctx.params;
    const answer = await readJson(request, Body);
    const db = await getDb();
    const intent = isIntentId(id) ? await getIntent(db, id) : null;
    if (!intent) throw new ApiError("not_found", "request_not_found");
    const trade = await answerOffer(db, intent, viewer, answer);
    if (trade) {
      notifySoon(db);
      checkTrailsSoon(db, [trade.id]);
    }
    return Response.json(await viewIntent(db, (await getIntent(db, id))!, { viewer }));
  },
);
