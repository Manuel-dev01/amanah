import { handlePublic } from "@/lib/api/errors";
import { getProof, usernameSchema } from "@/lib/api/public";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";

/** Free: everyone must be able to check a record without paying us. */
export const GET = handlePublic(
  async (request: Request, ctx: RouteContext<"/api/v1/proof/[username]">) => {
    await enforceLimit(`v1-proof:${clientIp(request)}`, 60, 60);
    const username = usernameSchema.parse((await ctx.params).username);
    return Response.json(await getProof(await getDb(), username), {
      headers: { "access-control-allow-origin": "*" },
    });
  },
);
