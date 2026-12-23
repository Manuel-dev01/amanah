import { after } from "next/server";
import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import {
  approveConnection,
  completeConnection,
  rememberWalletAge,
  resumeConnection,
  walletStatus,
} from "@/lib/wallet/connect";

export const GET = handle(async (request: Request) =>
  Response.json(walletStatus(await requireViewer(request))),
);

const Body = z.object({
  step: z.enum(["approve", "complete", "resume"]),
  paymentId: z.string().regex(/^[\w-]{1,100}$/),
  txid: z
    .string()
    .regex(/^[\w-]{1,100}$/)
    .optional(),
});

/** The server's half of Pi's payment flow. Answers with the connected wallet. */
export const POST = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  await enforceLimit(`wallet:${viewer.id}`, 30, 600);
  const { step, paymentId, txid } = await readJson(request, Body);
  const db = await getDb();
  let address: string | null = null;
  if (step === "approve") await approveConnection(db, viewer, paymentId);
  if (step === "complete") address = await completeConnection(db, viewer, paymentId, txid);
  if (step === "resume") address = await resumeConnection(db, viewer, paymentId);
  if (address && address !== viewer.walletAddress) {
    const wallet = address;
    after(() => rememberWalletAge(db, wallet));
  }
  return Response.json({ address });
});
