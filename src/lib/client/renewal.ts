"use client";

import type { Renewal, RenewalPlan } from "@/lib/payments/terms";
import { insidePiHost, piReady } from "@/lib/pi/sdk";
import { api, ApiFailure } from "./api";
import { getPersona } from "./persona";
import { authenticateWithPi } from "./pi-sign-in";

export type RenewalAction = "start" | "extend" | "stop";

/**
 * Starts, extends or stops Pro that renews by itself. The person signs it in
 * their own Pi Wallet, and our server then asks the blockchain what happened.
 */
export async function changeRenewal(
  action: RenewalAction,
  { plan, wallet, subId }: { plan: RenewalPlan; wallet: string; subId?: string },
): Promise<Renewal | null> {
  // Test users have no Pi account. Only exists in local development.
  if (getPersona()) {
    return (
      await api<{ renewal: Renewal }>("/api/dev/renewal", { method: "POST", json: { action } })
    ).renewal;
  }
  const refresh = async () =>
    (
      await api<{ renewal: Renewal | null }>("/api/pro/renewal", {
        method: "POST",
        json: { extended: action === "extend" },
      })
    ).renewal;

  if (!insidePiHost()) throw new ApiFailure(0, "pi_browser_required");
  const pi = await piReady();
  await authenticateWithPi();
  const contract = pi.SmartContract;
  if (!contract) throw new ApiFailure(0, "renewal_failed");
  const months = String(plan.months);
  const call = (mode: "simulate" | "submit") =>
    action === "start"
      ? contract.Subscription.subscribe(wallet, plan.serviceId, true, months, { mode })
      : action === "extend"
        ? contract.Subscription.extendSubscription(wallet, subId!, months, { mode })
        : contract.Subscription.cancel(wallet, subId!, { mode });

  try {
    // A dry run first, so nobody signs something that can't work.
    await call("simulate");
  } catch (error) {
    // Done already, perhaps on another phone: showing how it stands is enough.
    if (/AlreadySubscribed|AlreadyCancelled/.test(String(error))) return refresh();
    console.warn("[renewal]", error);
    throw new ApiFailure(0, "renewal_failed");
  }
  let sent: { hash?: string };
  try {
    sent = (await call("submit")) as { hash?: string };
  } catch (error) {
    console.warn("[renewal]", error);
    const cancelled = /cancel|reject|denied|closed/i.test(String(error));
    throw new ApiFailure(0, cancelled ? "payment_cancelled" : "renewal_failed");
  }
  if (!sent?.hash) throw new ApiFailure(0, "renewal_pending");
  for (let attempt = 0; attempt < 3; attempt++) {
    let status: string;
    try {
      ({ status } = await contract.pollTransaction(sent.hash));
      if (status === "SUCCESS") return await refresh();
    } catch (error) {
      // It was sent already. Not being able to look doesn't mean it failed.
      console.warn("[renewal]", error);
      break;
    }
    if (status === "FAILED") throw new ApiFailure(0, "renewal_failed");
  }
  // Sent, but not confirmed. It may still go through, so don't sign it twice.
  throw new ApiFailure(0, "renewal_pending");
}
