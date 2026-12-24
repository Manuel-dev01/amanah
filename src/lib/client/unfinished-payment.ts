"use client";

import type { PaymentResult } from "@/lib/payments/terms";
import { api, ApiFailure } from "./api";
import { getSession } from "./session";

/**
 * A payment that Pi started and our server hasn't finished, perhaps because the
 * phone lost its connection. Pi allows no new payment until it is cleared.
 */
interface Unfinished {
  id: string;
  txid?: string;
}
let waiting: Unfinished | null = null;
let running: Promise<PaymentResult | null> | null = null;

export function noteUnfinished(payment: unknown, txid?: string) {
  const id = (payment as { identifier?: unknown } | null)?.identifier;
  if (typeof id === "string") waiting = { id, txid };
}

export function forgetUnfinished(id: string) {
  if (waiting?.id === id) waiting = null;
}

/** Trying again can't change these. A 403 can: someone else may sign in. */
const isFinal = (error: unknown) =>
  error instanceof ApiFailure &&
  (error.reason === "wallet_taken" ||
    (error.reason === "payment_not_accepted" && error.status !== 403));

/** Finishes or clears it. Resolves with what it bought if it had been paid. */
export function finishPayment(): Promise<PaymentResult | null> {
  if (running) return running;
  if (!waiting || !getSession()) return Promise.resolve(null);
  const { id, txid } = waiting;
  running = api<{ result: PaymentResult | null }>("/api/payments", {
    method: "POST",
    // Knowing the transaction means the Pi has left, so never cancel then.
    json: txid ? { step: "complete", paymentId: id, txid } : { step: "resume", paymentId: id },
  })
    .then(
      ({ result }) => {
        forgetUnfinished(id);
        return result;
      },
      (error) => {
        if (isFinal(error)) forgetUnfinished(id);
        throw error;
      },
    )
    .finally(() => {
      running = null;
    });
  return running;
}

/** The same, for when nobody is waiting for the answer. */
export function finishPaymentQuietly() {
  finishPayment().catch((error) => console.warn("[pay] unfinished payment", error));
}
