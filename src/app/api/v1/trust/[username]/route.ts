import { handlePublic } from "@/lib/api/errors";
import { getTrust, usernameSchema } from "@/lib/api/public";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";

export const GET = handlePublic(
  async (request: Request, ctx: RouteContext<"/api/v1/trust/[username]">) => {
    await enforceLimit(`v1-trust:${clientIp(request)}`, 60, 60);
    const username = usernameSchema.parse((await ctx.params).username);
    return Response.json(await getTrust(await getDb(), username), {
      headers: {
        "access-control-allow-origin": "*",
        "cache-control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  },
);
