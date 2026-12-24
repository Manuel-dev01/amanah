import "server-only";
import { z } from "zod";
import { ApiError } from "@/lib/api/errors";
import { piPost, piGet } from "./platform";

/** What Pi says about a payment to the app. Only its server can say it. */
const paymentSchema = z.object({
  identifier: z.string().min(1),
  user_uid: z.string().min(1),
  amount: z.coerce.number(),
  metadata: z.unknown(),
  from_address: z.string().nullish(),
  direction: z.string(),
  network: z.string(),
  created_at: z.coerce.date().optional().catch(undefined),
  status: z.object({
    developer_approved: z.boolean(),
    transaction_verified: z.boolean(),
    developer_completed: z.boolean(),
    cancelled: z.boolean(),
    user_cancelled: z.boolean(),
  }),
  transaction: z.object({ txid: z.string().min(1), verified: z.boolean() }).nullish(),
});
export type PiPayment = z.infer<typeof paymentSchema>;

export interface PiPayments {
  get(id: string): Promise<PiPayment>;
  approve(id: string): Promise<PiPayment>;
  complete(id: string, txid: string): Promise<PiPayment>;
  cancel(id: string): Promise<PiPayment>;
}

function parse(body: unknown): PiPayment {
  const parsed = paymentSchema.safeParse(body);
  if (parsed.success) return parsed.data;
  // Field names only: the values say who paid.
  console.error(
    "[pi] unexpected payment shape",
    parsed.error.issues.map((i) => i.path.join(".")),
  );
  throw new ApiError("upstream_unavailable", "pi_unavailable");
}

const at = (id: string, step = "") => `/payments/${encodeURIComponent(id)}${step}`;

export const piPayments: PiPayments = {
  get: async (id) => parse(await piGet(at(id))),
  approve: async (id) => parse(await piPost(at(id, "/approve"))),
  complete: async (id, txid) => parse(await piPost(at(id, "/complete"), { txid })),
  cancel: async (id) => parse(await piPost(at(id, "/cancel"))),
};
