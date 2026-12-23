import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { PaymentBuildError, preparePayment } from "@/lib/chain/payment-xdr";
import { isMemo } from "@/lib/intents/codes";
import { guardSpikes, SPIKE_AMOUNT } from "@/lib/spikes/server";

const Body = z.object({
  source: z.string().trim().max(60),
  destination: z.string().trim().max(60),
  memo: z.string().refine(isMemo),
});

/** S1: an unsigned payment between two test wallets, for Pi Wallet to sign. */
export const POST = handle(async (request: Request) => {
  await guardSpikes(request);
  const body = await readJson(request, Body);
  try {
    const xdr = await preparePayment({ ...body, amount: SPIKE_AMOUNT });
    return Response.json({ xdr, amount: SPIKE_AMOUNT });
  } catch (error) {
    if (error instanceof PaymentBuildError) {
      throw new ApiError("invalid_request", `${error.side}_${error.code}`);
    }
    throw error;
  }
});
