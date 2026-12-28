import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { rateTrade, tradeDetail } from "@/lib/trades/service";
import { checkTrailsSoon } from "@/lib/trust/trails";

const body = z.object({ value: z.enum(["good", "problem"]) });

export const PUT = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/rating">) => {
    const viewer = await requireViewer(request);
    const id = z.uuid().parse((await ctx.params).id);
    const { value } = await readJson(request, body);
    const db = await getDb();
    await rateTrade(db, id, viewer, value);
    if (value === "good") checkTrailsSoon(db, [id]);
    return Response.json(await tradeDetail(db, id, viewer));
  },
);
