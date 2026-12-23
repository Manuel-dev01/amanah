import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { openDispute, respondToDispute, tradeDetail } from "@/lib/trades/service";

const body = z.object({ statement: z.string().trim().min(10).max(2000) });

/** Opens a dispute. */
export const POST = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/dispute">) => {
    const viewer = await requireViewer(request);
    await enforceLimit(`dispute:${viewer.id}`, 10, 3600);
    const id = z.uuid().parse((await ctx.params).id);
    const { statement } = await readJson(request, body);
    const db = await getDb();
    await openDispute(db, id, viewer, statement);
    return Response.json(await tradeDetail(db, id, viewer), { status: 201 });
  },
);

/** The other person's side of the story. */
export const PUT = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/dispute">) => {
    const viewer = await requireViewer(request);
    const id = z.uuid().parse((await ctx.params).id);
    const { statement } = await readJson(request, body);
    const db = await getDb();
    await respondToDispute(db, id, viewer, statement);
    return Response.json(await tradeDetail(db, id, viewer));
  },
);
