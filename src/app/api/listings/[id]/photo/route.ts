import { z } from "zod";
import { ApiError, handle } from "@/lib/api/errors";
import { getDb } from "@/lib/db";
import { listingPhoto } from "@/lib/listings/service";

export const GET = handle(
  async (_request: Request, ctx: RouteContext<"/api/listings/[id]/photo">) => {
    const id = z.uuid().parse((await ctx.params).id);
    const photo = await listingPhoto(await getDb(), id);
    if (!photo) throw new ApiError("not_found", "listing_not_found");
    return new Response(new Uint8Array(photo), {
      headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=3600" },
    });
  },
);
