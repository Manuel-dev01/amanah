import { randomBytes } from "node:crypto";
import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { memoFor } from "@/lib/intents/codes";
import { checkIntents, getIntent } from "@/lib/intents/service";
import { checkGiveBacks } from "@/lib/trades/give-back";
import { tradeDetail } from "@/lib/trades/service";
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
  const { id, amount, memo, wallet, back } = await readJson(
    request,
    z.object({
      id: z.string(),
      amount: z.string().optional(),
      /** False for someone who left the memo out. */
      memo: z.boolean().default(true),
      /** For people who haven't linked one. */
      wallet: z.string().optional(),
      /** The seller gives the Pi of this trade back. `id` is then the trade's. */
      back: z.boolean().default(false),
    }),
  );
  const from = viewer.walletAddress ?? wallet;
  const db = await getDb();
  if (back) {
    const { giveBack } = await tradeDetail(db, id, viewer);
    if (!giveBack?.amount || !giveBack.wallet || !from) throw new ApiError("not_found");
    const payment = {
      id: `dev-${randomBytes(6).toString("hex")}`,
      txHash: `dev${randomBytes(30).toString("hex")}`,
      from,
      to: giveBack.wallet,
      amount: giveBack.amount,
      memo: null,
      ledger: null,
      createdAt: new Date(),
    };
    const history = async () => ({ payments: [payment] });
    return Response.json({ givenBack: await checkGiveBacks(db, { ids: [id], history }) });
  }
  const intent = await getIntent(db, id);
  if (!intent || !from) throw new ApiError("not_found");
  if (intent.sellerId === viewer.id) throw new ApiError("conflict", "own_request");
  const payments = [
    ...(paid.get(id) ?? []),
    {
      id: `dev-${randomBytes(6).toString("hex")}`,
      txHash: `dev${randomBytes(30).toString("hex")}`,
      from,
      to: intent.sellerWallet,
      amount: amount ?? intent.amount,
      memo: memo ? memoFor(intent.shortCode) : null,
      ledger: null,
      createdAt: new Date(),
    },
  ];
  paid.set(id, payments);
  const { settled } = await checkIntents(db, [intent], async () => payments);
  return Response.json({ settled: settled.length });
});
