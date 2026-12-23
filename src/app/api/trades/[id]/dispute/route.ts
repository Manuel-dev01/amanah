import { after } from "next/server";
import { z } from "zod";
import { aiConfigured } from "@/lib/ai";
import { handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { disputeReason } from "@/lib/db/schema";
import { mediate } from "@/lib/trades/mediator";
import { openDispute, respondToDispute, tradeDetail, withdrawDispute } from "@/lib/trades/service";

export const maxDuration = 60;

const statement = z.string().trim().min(10).max(2000);
const Report = z.object({ reason: z.enum(disputeReason.enumValues), statement });
const Answer = z.object({ statement });

/** Opens a dispute. */
export const POST = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/dispute">) => {
    const viewer = await requireViewer(request);
    await enforceLimit(`dispute:${viewer.id}`, 10, 3600);
    const id = z.uuid().parse((await ctx.params).id);
    const report = await readJson(request, Report);
    const db = await getDb();
    await openDispute(db, id, viewer, report);
    return Response.json(await tradeDetail(db, id, viewer), { status: 201 });
  },
);

/** The other person's side of the story. */
export const PUT = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/dispute">) => {
    const viewer = await requireViewer(request);
    const id = z.uuid().parse((await ctx.params).id);
    const { statement } = await readJson(request, Answer);
    const db = await getDb();
    await respondToDispute(db, id, viewer, statement);
    // The mediator takes a while; nobody should have to wait for it here.
    if (aiConfigured()) after(() => mediate(db, id).then(() => undefined));
    return Response.json(await tradeDetail(db, id, viewer));
  },
);

/** The person who opened it can take it back. */
export const DELETE = handle(
  async (request: Request, ctx: RouteContext<"/api/trades/[id]/dispute">) => {
    const viewer = await requireViewer(request);
    const id = z.uuid().parse((await ctx.params).id);
    const db = await getDb();
    await withdrawDispute(db, id, viewer);
    return Response.json(await tradeDetail(db, id, viewer));
  },
);
