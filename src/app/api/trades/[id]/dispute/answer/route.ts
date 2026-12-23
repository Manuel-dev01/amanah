import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { answerProposal, tradeDetail } from "@/lib/trades/service";

export const PUT = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/dispute/answer">) => {
    const viewer = await requireViewer(request);
    const id = z.uuid().parse((await ctx.params).id);
    const { accept } = await readJson(request, z.object({ accept: z.boolean() }));
    const db = await getDb();
    await answerProposal(db, id, viewer, accept);
    return Response.json(await tradeDetail(db, id, viewer));
  },
);
