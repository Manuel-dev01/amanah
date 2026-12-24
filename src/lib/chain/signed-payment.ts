import "server-only";
import { Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { ApiError } from "@/lib/api/errors";
import { toStroops } from "@/lib/money";
import { network as currentNetwork, type NetworkConfig } from "@/lib/pi/network";
import { findTransaction } from "./horizon";

export interface ExpectedPayment {
  source: string;
  destination: string;
  amount: string;
  memo: string;
}

/** Accepts only the payment we built ourselves, now signed. Horizon checks the signature. */
export function readSignedPayment(
  signed: string,
  expected: ExpectedPayment,
  net: NetworkConfig = currentNetwork,
): { hash: string } {
  const refuse = () => new ApiError("invalid_request", "payment_not_accepted");
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(signed, net.passphrase);
  } catch {
    throw refuse();
  }
  if (!(tx instanceof Transaction) || tx.signatures.length === 0) throw refuse();
  const [operation] = tx.operations;
  if (
    tx.operations.length !== 1 ||
    operation.type !== "payment" ||
    !operation.asset.isNative() ||
    (operation.source && operation.source !== expected.source) ||
    tx.source !== expected.source ||
    operation.destination !== expected.destination ||
    toStroops(operation.amount) !== toStroops(expected.amount) ||
    tx.memo.type !== "text" ||
    memoText(tx.memo.value) !== expected.memo
  ) {
    throw refuse();
  }
  return { hash: Buffer.from(tx.hash()).toString("hex") };
}

const memoText = (value: unknown) =>
  typeof value === "string" ? value : Buffer.from(value as Uint8Array).toString("utf8");

/** What became of it. `unknown` may still go through, so nobody should pay again yet. */
export type SendResult =
  "sent" | "unknown" | "not_enough_pi" | "payment_too_late" | "wallet_failed";

/** Hands a signed payment to Pi's blockchain. Sending the same one twice is harmless. */
export async function sendSignedPayment(
  signed: string,
  hash: string,
  net: NetworkConfig = currentNetwork,
): Promise<{ result: SendResult; codes?: string }> {
  let codes = "";
  let refused = false;
  try {
    const response = await fetch(`${net.horizonUrl}/transactions`, {
      method: "POST",
      headers: { accept: "application/json" },
      body: new URLSearchParams({ tx: signed }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return { result: "sent" };
    refused = response.status === 400;
    const body = (await response.json().catch(() => null)) as {
      extras?: { result_codes?: { transaction?: string; operations?: string[] } };
    } | null;
    const found = body?.extras?.result_codes;
    codes = [found?.transaction, ...(found?.operations ?? [])].filter(Boolean).join(" ");
  } catch (error) {
    codes = error instanceof Error ? error.name : "network";
  }
  // Pi Wallet may have sent it already, and then a second try is refused.
  const onChain = await findTransaction(hash, net).catch(() => null);
  if (onChain?.successful) return { result: "sent", codes };
  // Another payment used this turn. It could be this same one, signed differently.
  if (!refused || !codes || /tx_bad_seq/.test(codes)) return { result: "unknown", codes };
  if (/underfunded|insufficient_balance/.test(codes)) return { result: "not_enough_pi", codes };
  if (/tx_too_late/.test(codes)) return { result: "payment_too_late", codes };
  return { result: "wallet_failed", codes };
}
