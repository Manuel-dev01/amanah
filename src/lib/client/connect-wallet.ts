"use client";

import { useCallback, useEffect, useState } from "react";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { CONNECT_AMOUNT, CONNECT_KIND, type WalletStatus } from "@/lib/wallet/terms";
import { api, ApiFailure } from "./api";
import { getPersona } from "./persona";
import { authenticateWithPi } from "./pi-sign-in";
import { finishPayment, forgetUnfinished, noteUnfinished } from "./unfinished-payment";

const step = (json: { step: "approve" | "complete"; paymentId: string; txid?: string }) =>
  api<{ address: string }>("/api/wallet", { method: "POST", json });

/**
 * Opens Pi's payment screen for the 0.01 Pi and resolves with the wallet that
 * paid. The address comes from Pi through our server, never from the phone.
 */
export async function connectWallet(memo: string): Promise<string> {
  // Test users have no Pi account. Only exists in local development.
  if (getPersona()) {
    return (await api<{ address: string }>("/api/dev/wallet", { method: "POST" })).address;
  }
  if (!insidePiHost()) throw new ApiFailure(0, "pi_browser_required");
  const pi = await piReady();
  await authenticateWithPi();
  const already = await finishPayment();
  if (already) return already;

  return new Promise<string>((resolve, reject) => {
    const opened = pi.createPayment(
      { amount: CONNECT_AMOUNT, memo, metadata: { kind: CONNECT_KIND } },
      {
        onReadyForServerApproval: (paymentId) => {
          step({ step: "approve", paymentId }).catch(reject);
        },
        onReadyForServerCompletion: (paymentId, txid) => {
          // Kept until it's done, so trying again finishes this one.
          noteUnfinished({ identifier: paymentId }, txid);
          step({ step: "complete", paymentId, txid }).then(({ address }) => {
            forgetUnfinished(paymentId);
            resolve(address);
          }, reject);
        },
        onCancel: () => reject(new ApiFailure(0, "payment_cancelled")),
        onError: (error, payment) => {
          if (!payment) return reject(error);
          noteUnfinished(payment);
          finishPayment().then(
            (address) =>
              address ? resolve(address) : reject(new ApiFailure(0, "payment_cleared")),
            reject,
          );
        },
      },
    );
    Promise.resolve(opened).catch(reject);
  });
}

/** The viewer's wallet, or undefined while loading and when it can't be read. */
export function useWallet(enabled = true) {
  const [wallet, setWallet] = useState<WalletStatus>();
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(() => {
    if (!enabled) return;
    api<WalletStatus>("/api/wallet").then((status) => {
      setError(null);
      setWallet(status);
    }, setError);
  }, [enabled]);
  useEffect(reload, [reload]);
  return { wallet, error, reload };
}
