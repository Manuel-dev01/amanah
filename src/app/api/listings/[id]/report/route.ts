import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb, schema } from "@/lib/db";
import { reportListing } from "@/lib/listings/service";

const Body = z.object({ reason: z.enum(schema.listingReportReason.enumValues) });

export const POST = handle(
  async (request: Request, ctx: RouteContext<"/api/listings/[id]/report">) => {
    const viewer = await requireViewer(request);
    await enforceLimit(`listing-report:${viewer.id}`, 20, 86_400);
    const id = z.uuid().parse((await ctx.params).id);
    const { reason } = await readJson(request, Body);
    await reportListing(await getDb(), viewer, id, reason);
    return Response.json({ reported: true });
  },
);
