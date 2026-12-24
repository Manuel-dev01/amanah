import { Keypair } from "@stellar/stellar-sdk";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { approvePayment, completePayment } from "@/lib/payments/service";
import { PRICES } from "@/lib/payments/terms";
import { network } from "@/lib/pi/network";
import type { PiPayment } from "@/lib/pi/payments";

/**
 * Local development only: pretends the test user paid, with a made-up Pi behind
 * the real steps. Doesn't exist in a production build.
 */
export const POST = handle(async (request: Request) => {
  if (!devPersonasEnabled()) throw new ApiError("not_found");
  const viewer = await requireViewer(request);
  const { kind } = await readJson(
    request,
    z.object({ kind: z.enum(["connect_wallet", "pro_month"]) }),
  );
  const id = `dev-${randomUUID()}`;
  let payment: PiPayment = {
    identifier: id,
    user_uid: viewer.piUid,
    amount: PRICES[kind],
    metadata: { kind },
    from_address: Keypair.random().publicKey(),
    direction: "user_to_app",
    network: network.passphrase,
    created_at: new Date(),
    status: {
      developer_approved: false,
      transaction_verified: false,
      developer_completed: false,
      cancelled: false,
      user_cancelled: false,
    },
  };
  const update = (status: Partial<PiPayment["status"]>, more: Partial<PiPayment> = {}) =>
    (payment = { ...payment, ...more, status: { ...payment.status, ...status } });
  const pretend = {
    get: async () => payment,
    approve: async () => update({ developer_approved: true }),
    complete: async (_: string, txid: string) =>
      update(
        { developer_completed: true, transaction_verified: true },
        { transaction: { txid, verified: true } },
      ),
    cancel: async () => update({ cancelled: true }),
  };
  const db = await getDb();
  await approvePayment(db, viewer, id, pretend);
  return Response.json({ result: await completePayment(db, viewer, id, `tx-${id}`, pretend) });
});
