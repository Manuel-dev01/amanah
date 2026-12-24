import "server-only";
import { randomUUID } from "node:crypto";
import { schema, type Db } from "@/lib/db";
import { PI_NETWORK } from "@/lib/pi/network";

/**
 * How paying with Pi Wallet went, so we can fix what fails on real phones. Says
 * nothing about who paid whom: no name, no wallet, no request, only the kind of
 * phone. Read them with `npm run spikes:report`.
 */
export async function noteWallet(
  db: Db,
  request: Request,
  note: { step: string; ok: boolean; detail: Record<string, unknown> },
) {
  const agent = request.headers.get("user-agent") ?? "";
  const device = /android/i.test(agent)
    ? "Android"
    : /iphone|ipad/i.test(agent)
      ? "iPhone"
      : "other";
  await db
    .insert(schema.spikeLogs)
    .values({
      runId: randomUUID(),
      spike: "S1",
      step: note.step,
      outcome: note.ok ? "ok" : "error",
      durationMs: 0,
      network: PI_NETWORK,
      device,
      detail: note.detail,
    })
    // Never worth failing a payment for.
    .catch((error) => console.warn("[wallet note]", error));
}

/** Wallet addresses and signed payments, which can turn up inside an error text. */
export const withoutSecrets = (text: string) =>
  text.replace(/\b[GSMC][A-Z2-7]{55,}\b/g, "[wallet]").replace(/[A-Za-z0-9+/=]{60,}/g, "[data]");
