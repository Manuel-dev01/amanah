import { eq } from "drizzle-orm";
import { ApiError, handle } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { PaymentBuildError, preparePayment } from "@/lib/chain/payment-xdr";
import { getDb, schema } from "@/lib/db";
import { isIntentId, memoFor } from "@/lib/intents/codes";
import { checkIntents, effectiveStatus, getIntent } from "@/lib/intents/service";

/** Path A: the unsigned payment for the buyer to sign in their own Pi Wallet. */
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/intents/[id]/xdr">) => {
  const viewer = await requireViewer(request);
  const { id } = await ctx.params;
  if (!isIntentId(id)) throw new ApiError("not_found", "request_not_found");
  await enforceLimit(`xdr:${viewer.id}`, 20, 600);
  const db = await getDb();
  const intent = await getIntent(db, id);
  if (!intent) throw new ApiError("not_found", "request_not_found");
  if (intent.sellerId === viewer.id) throw new ApiError("conflict", "own_request");
  if (effectiveStatus(intent) !== "open") throw new ApiError("conflict", "request_closed");
  if (!viewer.walletAddress) throw new ApiError("conflict", "buyer_wallet_missing");

  try {
    const xdr = await preparePayment({
      source: viewer.walletAddress,
      destination: intent.sellerWallet,
      amount: intent.amount,
      memo: memoFor(intent.shortCode),
    });
    // The buyer may have paid by hand, or a first try may have arrived after all.
    // Looked up after building: an earlier payment uses up the same sequence number.
    await checkIntents(db, [intent]);
    const latest = await getIntent(db, id);
    if (!latest || effectiveStatus(latest) !== "open" || latest.underpaidAmount) {
      throw new ApiError("conflict", "request_closed");
    }
    await db.update(schema.intents).set({ path: "A" }).where(eq(schema.intents.id, intent.id));
    return Response.json({ xdr });
  } catch (error) {
    if (error instanceof PaymentBuildError) {
      throw new ApiError("conflict", `${error.side}_${error.code}`);
    }
    throw error;
  }
});
