import "server-only";
import {
  Keypair,
  rpc,
  scValToNative,
  Address,
  Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ApiError } from "@/lib/api/errors";
import { ContractCallError, rpcServer, sendAndWait } from "@/lib/chain/soroban";
import { schema, type Db } from "@/lib/db";
import { fromStroops } from "@/lib/money";
import { network as currentNetwork, type NetworkConfig } from "@/lib/pi/network";
import { MAX_SECONDS, piToken, requirements, type PaymentReceipt } from "./terms";

const { agentPayments } = schema;

/** The agent can fix this and try again. Nothing was taken unless `txid` is set. */
export class PaymentRefused extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = "PaymentRefused";
  }
}

const payloadSchema = z.object({
  x402Version: z.literal(2),
  accepted: z.object({ scheme: z.string(), network: z.string() }).loose(),
  payload: z.object({ transaction: z.string().max(20_000) }),
});

/** How long an answer that was paid for can be asked for again, if it got lost. */
const REPEAT_MS = 3_600_000;

/**
 * Takes the payment apart and accepts only one thing: a signed transfer of
 * exactly the price, from the wallet that signed it, to Amanah's.
 */
export function readPayment(
  raw: unknown,
  net: NetworkConfig = currentNetwork,
  now = new Date(),
): { tx: Transaction; hash: string; payer: string } {
  const wanted = requirements(net);
  if (!wanted) throw new ApiError("not_configured", "agent_payments_closed");
  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) throw new PaymentRefused("invalid_payload");
  const { accepted, payload } = parsed.data;
  if (accepted.scheme !== wanted.scheme) throw new PaymentRefused("unsupported_scheme");
  if (accepted.network !== wanted.network) throw new PaymentRefused("wrong_network");

  let tx;
  try {
    tx = TransactionBuilder.fromXDR(payload.transaction, net.passphrase);
  } catch {
    throw new PaymentRefused("invalid_transaction");
  }
  if (!(tx instanceof Transaction)) throw new PaymentRefused("fee_bump_not_supported");
  const [operation] = tx.operations;
  if (
    tx.operations.length !== 1 ||
    operation.type !== "invokeHostFunction" ||
    operation.func.type !== "hostFunctionTypeInvokeContract" ||
    (operation.source && operation.source !== tx.source)
  ) {
    throw new PaymentRefused("not_a_single_transfer");
  }
  const { contractAddress, functionName, args } = operation.func.invokeContract;
  if (
    Address.fromScAddress(contractAddress).toString() !== piToken(net) ||
    functionName.toString() !== "transfer" ||
    args.length !== 3
  ) {
    throw new PaymentRefused("not_a_single_transfer");
  }
  const [from, to, amount] = args.map((arg) => scValToNative(arg) as unknown);
  if (from !== tx.source) throw new PaymentRefused("payer_mismatch");
  if (to !== wanted.payTo) throw new PaymentRefused("wrong_recipient");
  if (amount !== BigInt(wanted.amount)) throw new PaymentRefused("wrong_amount");

  const until = Number(tx.timeBounds?.maxTime ?? 0) * 1000;
  if (until <= now.getTime()) throw new PaymentRefused("payment_expired");
  // Without an end, a payment we gave up on could still go through much later.
  if (until > now.getTime() + (MAX_SECONDS + 60) * 1000) throw new PaymentRefused("valid_too_long");

  const hash = tx.hash();
  const key = Keypair.fromPublicKey(tx.source);
  if (!tx.signatures.some(({ signature }) => key.verify(hash, signature.toBytes()))) {
    throw new PaymentRefused("invalid_signature");
  }
  return { tx, hash: Buffer.from(hash).toString("hex"), payer: tx.source };
}

/**
 * Sends the payment and waits until Pi's blockchain has it. Each one buys one
 * answer, which can be asked for again with the same payment if it got lost.
 */
export async function takePayment(
  db: Db,
  raw: unknown,
  resource: string,
  {
    now = new Date(),
    net = currentNetwork,
    server = rpcServer(net) as Pick<rpc.Server, "sendTransaction" | "getTransaction">,
    wait = undefined as { attempts?: number; pauseMs?: number } | undefined,
  } = {},
): Promise<PaymentReceipt> {
  const wanted = requirements(net)!;
  const hashOf = (value: unknown) => {
    // An answer can be asked for again after its payment has expired.
    const parsed = payloadSchema.safeParse(value);
    if (!parsed.success) return null;
    try {
      const tx = TransactionBuilder.fromXDR(parsed.data.payload.transaction, net.passphrase);
      return Buffer.from(tx.hash()).toString("hex");
    } catch {
      return null;
    }
  };
  const receipt = (transaction: string, payer: string): PaymentReceipt => ({
    success: true,
    transaction,
    network: wanted.network,
    payer,
    amount: wanted.amount,
  });

  const known = hashOf(raw);
  const [earlier] = known
    ? await db.select().from(agentPayments).where(eq(agentPayments.txHash, known))
    : [];
  if (earlier) {
    if (earlier.resource !== resource) throw new PaymentRefused("payment_already_used");
    if (earlier.status === "failed") throw new PaymentRefused("payment_failed");
    if (earlier.status === "settled") {
      if (now.getTime() - earlier.createdAt.getTime() > REPEAT_MS) {
        throw new PaymentRefused("payment_already_used");
      }
      return receipt(earlier.txHash, earlier.payer);
    }
  }

  const NOT_FOUND = rpc.Api.GetTransactionStatus.NOT_FOUND;
  const settled = async (hash: string) => {
    await db
      .update(agentPayments)
      .set({ status: "settled", settledAt: now })
      .where(eq(agentPayments.txHash, hash));
  };
  if (earlier) {
    // We sent it before and never heard back.
    const found = await server.getTransaction(earlier.txHash);
    if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      await settled(earlier.txHash);
      return receipt(earlier.txHash, earlier.payer);
    }
  }

  const { tx, hash, payer } = readPayment(raw, net, now);
  if (!earlier) {
    // Already on the blockchain and not through us: it could be someone else's.
    if ((await server.getTransaction(hash)).status !== NOT_FOUND) {
      throw new PaymentRefused("payment_already_used");
    }
    const [claimed] = await db
      .insert(agentPayments)
      .values({
        txHash: hash,
        payer,
        resource,
        amount: fromStroops(BigInt(wanted.amount)),
        network: net.id,
        status: "sending",
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning();
    if (!claimed) throw new ApiError("conflict", "payment_in_progress", 5);
  }

  try {
    await sendAndWait(tx, server, wait);
  } catch (error) {
    if (!(error instanceof ContractCallError)) throw error;
    console.warn(`[x402] ${hash}: ${error.message}`);
    if (error.code === "not_confirmed") throw new ApiError("conflict", "payment_in_progress", 5);
    if (error.code === "failed") {
      await db
        .update(agentPayments)
        .set({ status: "failed" })
        .where(eq(agentPayments.txHash, hash));
      throw new PaymentRefused("payment_failed");
    }
    await db.delete(agentPayments).where(eq(agentPayments.txHash, hash));
    throw new PaymentRefused("payment_rejected");
  }
  await settled(hash);
  return receipt(hash, payer);
}
