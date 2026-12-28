import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { praiseTrade, tradeDetail } from "@/lib/trades/service";
import { MAX_PRAISE, PRAISE } from "@/lib/trust/praise";

const body = z.object({ praise: z.array(z.enum(PRAISE)).max(MAX_PRAISE) });

export const PUT = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/praise">) => {
    const viewer = await requireViewer(request);
    const id = z.uuid().parse((await ctx.params).id);
    const { praise } = await readJson(request, body);
    const db = await getDb();
    await praiseTrade(db, id, viewer, praise);
    return Response.json(await tradeDetail(db, id, viewer));
  },
);
