import { randomBytes } from "node:crypto";
import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { memoFor } from "@/lib/intents/codes";
import { checkIntents, getIntent } from "@/lib/intents/service";
import type { ChainPayment } from "@/lib/chain/horizon";

/** Earlier pretend payments, so that paying in parts adds up. */
const paid = new Map<string, ChainPayment[]>();

/**
 * Local development only: pretends the test user paid, so the paid screens can
 * be worked on without a wallet. Doesn't exist in a production build.
 */
export const POST = handle(async (request: Request) => {
  if (!devPersonasEnabled()) throw new ApiError("not_found");
  const viewer = await requireViewer(request);
  const { id, amount } = await readJson(
    request,
    z.object({ id: z.string(), amount: z.string().optional() }),
  );
  const db = await getDb();
  const intent = await getIntent(db, id);
  if (!intent || !viewer.walletAddress) throw new ApiError("not_found");
  if (intent.sellerId === viewer.id) throw new ApiError("conflict", "own_request");
  const payments = [
    ...(paid.get(id) ?? []),
    {
      id: `dev-${randomBytes(6).toString("hex")}`,
      txHash: `dev${randomBytes(30).toString("hex")}`,
      from: viewer.walletAddress,
      to: intent.sellerWallet,
      amount: amount ?? intent.amount,
      memo: memoFor(intent.shortCode),
      ledger: null,
      createdAt: new Date(),
    },
  ];
  paid.set(id, payments);
  const { settled } = await checkIntents(db, [intent], async () => payments);
  return Response.json({ settled: settled.length });
});
