import { z } from "zod";
import { handlePublic } from "@/lib/api/errors";
import { usernameSchema } from "@/lib/api/public";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";
import { openPicked, openSales } from "@/lib/trust/open-sales";
import { MAX_PICKS } from "@/lib/trust/sales";

const headers = { "access-control-allow-origin": "*" };
const keys = z
  .string()
  .transform((list) => list.split(","))
  .pipe(z.array(z.string().regex(/^[0-9a-f]{24}$/)).max(MAX_PICKS));

/**
 * The sales behind a record, for counting them again. With `open`, up to five
 * of them as payments on Pi's blockchain. A phone asks for the list first and
 * picks afterwards.
 */
export const GET = handlePublic(
  async (request: Request, ctx: RouteContext<"/api/v1/sales/[username]">) => {
    await enforceLimit(`v1-sales:${clientIp(request)}`, 30, 60);
    const username = usernameSchema.parse((await ctx.params).username);
    const open = new URL(request.url).searchParams.get("open");
    const db = await getDb();
    return Response.json(
      open === null
        ? await openSales(db, username)
        : { opened: await openPicked(db, username, keys.parse(open)) },
      { headers },
    );
  },
);
