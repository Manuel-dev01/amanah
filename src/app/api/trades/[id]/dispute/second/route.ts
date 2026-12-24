import { after } from "next/server";
import { z } from "zod";
import { aiConfigured } from "@/lib/ai";
import { handle } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { mediate } from "@/lib/trades/mediator";
import { askSecondLook, tradeDetail } from "@/lib/trades/service";

export const maxDuration = 90;

/** A fresh reading after someone refused the first suggestion. */
export const POST = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/dispute/second">) => {
    const viewer = await requireViewer(request);
    const id = z.uuid().parse((await ctx.params).id);
    const db = await getDb();
    await askSecondLook(db, id, viewer);
    if (aiConfigured()) after(() => mediate(db, id).then(() => undefined));
    return Response.json(await tradeDetail(db, id, viewer));
  },
);
