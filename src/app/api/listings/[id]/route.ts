import { z } from "zod";
import { handle } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { deleteListing, myListings } from "@/lib/listings/service";

export const DELETE = handle(async (request: Request, ctx: RouteContext<"/api/listings/[id]">) => {
  const viewer = await requireViewer(request);
  const id = z.uuid().parse((await ctx.params).id);
  const db = await getDb();
  await deleteListing(db, viewer, id);
  return Response.json(await myListings(db, viewer));
});
