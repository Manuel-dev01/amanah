"use client";

import type { SendResult } from "@/lib/chain/signed-payment";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { signedXdrFrom } from "@/lib/pi/signed-xdr";
import { api, ApiFailure } from "./api";
import { getPersona } from "./persona";
import { authenticateWithPi } from "./pi-sign-in";

/** `sending` is past the point where nothing was paid. */
export type PayStep = "signing" | "sending";

/**
 * Pays another person: our server prepares the payment, the buyer signs it in
 * their own Pi Wallet, and our server passes it on. Fails only when nothing was
 * paid. `unknown` means it may still arrive, so nobody should pay again yet.
 */
export async function payPerson(
  intentId: string,
  onStep: (step: PayStep) => void = () => {},
): Promise<"sent" | "unknown"> {
  // Test users have no Pi account. Only exists in local development.
  if (getPersona()) {
    await api("/api/dev/pay", { method: "POST", json: { id: intentId } });
    return "sent";
  }
  const note = (step: "prepare" | "sign", ok: boolean, message: string) =>
    void api(`/api/intents/${intentId}/wallet-note`, {
      method: "POST",
      json: { step, ok, message: message.slice(0, 400) },
    }).catch(() => {});

  if (!insidePiHost()) throw new ApiFailure(0, "pi_browser_required");
  const pi = await piReady();
  await authenticateWithPi();
  const { xdr } = await api<{ xdr: string }>(`/api/intents/${intentId}/xdr`, { method: "POST" });

  // Without an answer after this one, Pi Wallet never opened.
  note("prepare", true, "asked Pi Wallet to sign");
  let answer: unknown;
  onStep("signing");
  try {
    answer = await pi.Wallet.signTransaction(xdr);
  } catch (error) {
    note("sign", false, String(error));
    const cancelled = /cancel|reject|denied|closed/i.test(String(error));
    throw new ApiFailure(0, cancelled ? "payment_cancelled" : "wallet_failed");
  }
  const signed = signedXdrFrom(answer);
  note("sign", signed !== null, shapeOf(answer));
  onStep("sending");
  // It said yes but gave us nothing to send. It may have sent it by itself.
  if (!signed) return "unknown";
  let result: SendResult;
  try {
    ({ result } = await api<{ result: SendResult }>(`/api/intents/${intentId}/signed`, {
      method: "POST",
      json: { xdr: signed },
      timeout: 60_000,
    }));
  } catch (error) {
    // Refused before it was sent. Anything else may have reached the blockchain.
    if (error instanceof ApiFailure && error.reason === "payment_not_accepted") throw error;
    console.warn("[pay]", error);
    return "unknown";
  }
  if (result === "sent" || result === "unknown") return result;
  throw new ApiFailure(0, result);
}

/** Which fields an answer has, without what is in them. */
function shapeOf(value: unknown): string {
  if (!value || typeof value !== "object") return typeof value;
  return Object.entries(value)
    .map(([key, item]) => `${key}: ${typeof item}`)
    .join(", ");
}
