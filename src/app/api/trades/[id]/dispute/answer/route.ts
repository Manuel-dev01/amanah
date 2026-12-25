import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { notifySoon } from "@/lib/notifications";
import { answerProposal, tradeDetail } from "@/lib/trades/service";

export const PUT = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/dispute/answer">) => {
    const viewer = await requireViewer(request);
    const id = z.uuid().parse((await ctx.params).id);
    const answer = await readJson(
      request,
      z.object({ accept: z.boolean(), suggestion: z.string().max(60) }),
    );
    const db = await getDb();
    await answerProposal(db, id, viewer, answer);
    notifySoon(db);
    return Response.json(await tradeDetail(db, id, viewer));
  },
);
