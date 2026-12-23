import { z } from "zod";
import { ApiError, handle } from "@/lib/api/errors";
import { incomingPaymentsSince } from "@/lib/chain/horizon";
import { isWalletAddress } from "@/lib/chain/payment-xdr";
import { isMemo } from "@/lib/intents/codes";
import { guardSpikes } from "@/lib/spikes/server";

const Query = z.object({
  account: z.string().trim().refine(isWalletAddress),
  memo: z.string().refine(isMemo),
});

/** S1 and S6: the same lookup the real watcher uses, for one memo. */
export const GET = handle(async (request: Request) => {
  await guardSpikes(request);
  const { account, memo } = Query.parse(Object.fromEntries(new URL(request.url).searchParams));
  try {
    const payments = await incomingPaymentsSince(account, new Date(Date.now() - 15 * 60_000));
    return Response.json({ payment: payments.find((p) => p.memo === memo) ?? null });
  } catch (error) {
    console.error("[spikes] horizon", error);
    throw new ApiError("upstream_unavailable", "horizon_unavailable");
  }
});
