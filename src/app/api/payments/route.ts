import { after } from "next/server";
import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { approvePayment, completePayment, resumePayment } from "@/lib/payments/service";
import type { PaymentResult } from "@/lib/payments/terms";
import { rememberWalletAge } from "@/lib/payments/wallet";

const Body = z.object({
  step: z.enum(["approve", "complete", "resume"]),
  paymentId: z.string().regex(/^[\w-]{1,100}$/),
  txid: z
    .string()
    .regex(/^[\w-]{1,100}$/)
    .optional(),
});

/** The server's half of Pi's payment flow. Answers with what was bought. */
export const POST = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  await enforceLimit(`payment:${viewer.id}`, 40, 600);
  const { step, paymentId, txid } = await readJson(request, Body);
  const db = await getDb();
  let result: PaymentResult | null = null;
  if (step === "approve") await approvePayment(db, viewer, paymentId);
  if (step === "complete") result = await completePayment(db, viewer, paymentId, txid);
  if (step === "resume") result = await resumePayment(db, viewer, paymentId);
  if (result?.kind === "connect_wallet" && result.address !== viewer.walletAddress) {
    const { address } = result;
    after(() => rememberWalletAge(db, address));
  }
  return Response.json({ result });
});
