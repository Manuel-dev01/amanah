import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { isIntentId } from "@/lib/intents/codes";
import { checkIntents, getIntent, namePayer } from "@/lib/intents/service";
import { viewIntent } from "@/lib/intents/view";

const Body = z.object({ address: z.string().trim().toUpperCase().max(100) });

/** "I paid from this wallet": the last way to find a payment nothing else matched. */
export const PUT = handle(
  async (request: Request, ctx: RouteContext<"/api/intents/[id]/payer">) => {
    const viewer = await requireViewer(request);
    await enforceLimit(`payer:${viewer.id}`, 20, 600);
    const { id } = await ctx.params;
    const { address } = await readJson(request, Body);
    if (!StrKey.isValidEd25519PublicKey(address)) {
      throw new ApiError("invalid_request", "invalid_address");
    }
    const db = await getDb();
    const intent = isIntentId(id) ? await getIntent(db, id) : null;
    if (!intent) throw new ApiError("not_found", "request_not_found");
    await checkIntents(db, [await namePayer(db, intent, viewer, address)]);
    return Response.json(await viewIntent(db, (await getIntent(db, id))!, { viewer }));
  },
);
