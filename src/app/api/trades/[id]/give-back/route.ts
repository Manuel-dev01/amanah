import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { HorizonError } from "@/lib/chain/horizon";
import { getDb } from "@/lib/db";
import { notifySoon } from "@/lib/notifications";
import { checkGiveBacks, confirmGiveBack, offerGiveBack } from "@/lib/trades/give-back";
import { loadForParty, tradeDetail } from "@/lib/trades/service";

type Context = RouteContext<"/api/trades/[id]/give-back">;

async function start(request: Request, ctx: Context) {
  const viewer = await requireViewer(request);
  const id = z.uuid().parse((await ctx.params).id);
  const db = await getDb();
  const { trade } = await loadForParty(db, id, viewer);
  return {
    db,
    viewer,
    trade,
    answer: async () => Response.json(await tradeDetail(db, id, viewer)),
  };
}

/** The seller wants to give the Pi back. */
export const POST = handle(async (request: Request, ctx: Context) => {
  const { db, viewer, trade, answer } = await start(request, ctx);
  const { giveBack } = await tradeDetail(db, trade.id, viewer);
  if (giveBack?.state === "open") {
    await offerGiveBack(db, trade, viewer);
    notifySoon(db);
  } else if (!giveBack) {
    throw new ApiError("conflict", "nothing_to_give_back");
  }
  return answer();
});

/** The buyer says whether the wallet is theirs. */
export const PUT = handle(async (request: Request, ctx: Context) => {
  const { mine } = await readJson(request, z.object({ mine: z.boolean() }));
  const { db, viewer, trade, answer } = await start(request, ctx);
  await confirmGiveBack(db, trade, viewer, mine);
  notifySoon(db);
  return answer();
});

/** Looks on the blockchain now. */
export const PATCH = handle(async (request: Request, ctx: Context) => {
  const { db, viewer, trade, answer } = await start(request, ctx);
  await enforceLimit(`give-back:${viewer.id}`, 30, 60);
  try {
    if (await checkGiveBacks(db, { ids: [trade.id] })) notifySoon(db);
  } catch (error) {
    if (!(error instanceof HorizonError)) throw error;
    console.warn("[give-back] Pi's server didn't answer", error);
  }
  return answer();
});
