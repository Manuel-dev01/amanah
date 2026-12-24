import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { noteWallet, withoutSecrets } from "@/lib/intents/wallet-notes";

const body = z.object({
  step: z.enum(["prepare", "sign"]),
  ok: z.boolean(),
  /** An error text, or which fields Pi Wallet's answer had. Never their values. */
  message: z.string().max(400),
});

/** The buyer's phone says how Pi Wallet answered. Nothing depends on it. */
export const POST = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  await enforceLimit(`wallet-note:${viewer.id}`, 30, 600);
  const { step, ok, message } = await readJson(request, body);
  await noteWallet(await getDb(), request, {
    step,
    ok,
    detail: { message: withoutSecrets(message) },
  });
  return Response.json({ ok: true });
});
