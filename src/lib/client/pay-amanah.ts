"use client";

import { PRICES, type PaymentKind, type PaymentResult } from "@/lib/payments/terms";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { api, ApiFailure } from "./api";
import { getPersona } from "./persona";
import { authenticateWithPi } from "./pi-sign-in";
import { finishPayment, forgetUnfinished, noteUnfinished } from "./unfinished-payment";

type Bought<K extends PaymentKind> = Extract<PaymentResult, { kind: K }>;

/**
 * Opens Pi's payment screen for something Amanah charges for, and resolves with
 * what was bought. That comes from Pi through our server, never from the phone.
 */
export async function payAmanah<K extends PaymentKind>(kind: K, memo: string): Promise<Bought<K>> {
  const wanted = (result: PaymentResult | null) =>
    result?.kind === kind ? (result as Bought<K>) : null;
  const send = async (path: string, json: object) =>
    (await api<{ result: PaymentResult | null }>(path, { method: "POST", json, timeout: 60_000 }))
      .result;

  // Test users have no Pi account. Only exists in local development.
  if (getPersona()) return wanted(await send("/api/dev/payment", { kind }))!;
  if (!insidePiHost()) throw new ApiFailure(0, "pi_browser_required");
  const pi = await piReady();
  await authenticateWithPi();
  const already = wanted(await finishPayment());
  if (already) return already;

  return new Promise<Bought<K>>((resolve, reject) => {
    const opened = pi.createPayment(
      { amount: PRICES[kind], memo, metadata: { kind } },
      {
        onReadyForServerApproval: (paymentId) => {
          send("/api/payments", { step: "approve", paymentId }).catch(reject);
        },
        onReadyForServerCompletion: (paymentId, txid) => {
          // Kept until it's done, so trying again finishes this one.
          noteUnfinished({ identifier: paymentId }, txid);
          send("/api/payments", { step: "complete", paymentId, txid }).then((result) => {
            forgetUnfinished(paymentId);
            resolve(result as Bought<K>);
          }, reject);
        },
        onCancel: () => reject(new ApiFailure(0, "payment_cancelled")),
        onError: (error, payment) => {
          if (!payment) {
            console.warn("[pay]", error);
            // Pi says this when someone hasn't made a wallet yet.
            const none = /have a (\w+ )?wallet|no.?suitable.?wallet/i.test(String(error));
            return reject(new ApiFailure(0, none ? "no_pi_wallet" : "pi_payment_failed"));
          }
          noteUnfinished(payment);
          finishPayment().then((result) => {
            const done = wanted(result);
            if (done) resolve(done);
            else reject(new ApiFailure(0, "payment_cleared"));
          }, reject);
        },
      },
    );
    Promise.resolve(opened).catch(reject);
  });
}
