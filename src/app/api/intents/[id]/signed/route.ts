import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { readSignedPayment, sendSignedPayment } from "@/lib/chain/signed-payment";
import { getDb } from "@/lib/db";
import { isIntentId, memoFor } from "@/lib/intents/codes";
import { getIntent } from "@/lib/intents/service";
import { noteWallet } from "@/lib/intents/wallet-notes";

const body = z.object({ xdr: z.string().min(1).max(10_000) });

/**
 * Passes on the payment the buyer has just signed. Nothing is marked paid here:
 * the chain watcher decides that, the same as for a payment made by hand.
 */
export const POST = handle(
  async (request: Request, ctx: RouteContext<"/api/intents/[id]/signed">) => {
    const viewer = await requireViewer(request);
    const { id } = await ctx.params;
    await enforceLimit(`signed:${viewer.id}`, 20, 600);
    const { xdr } = await readJson(request, body);
    const db = await getDb();
    const intent = isIntentId(id) ? await getIntent(db, id) : null;
    if (!intent) throw new ApiError("not_found", "request_not_found");
    // An expired one is still let through: it was signed in time and gets matched.
    if (intent.status === "paid" || intent.status === "cancelled") {
      throw new ApiError("conflict", "request_closed");
    }
    if (!viewer.walletAddress) throw new ApiError("conflict", "buyer_wallet_missing");
    const { hash } = readSignedPayment(xdr, {
      source: viewer.walletAddress,
      destination: intent.sellerWallet,
      amount: intent.amount,
      memo: memoFor(intent.shortCode),
    });
    const { result, codes } = await sendSignedPayment(xdr, hash);
    await noteWallet(db, request, {
      step: "send",
      ok: result === "sent",
      detail: { result, codes },
    });
    return Response.json({ result });
  },
);
