import { z } from "zod";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { shortCodeFromMemo } from "@/lib/intents/codes";
import { createIntent, getIntentByShortCode } from "@/lib/intents/service";
import { viewIntent } from "@/lib/intents/view";
import { findUserByUsername } from "@/lib/trust/service";

const body = z.object({
  amount: z.string().max(20),
  item: z.string().max(80).nullish(),
  /** Set when a buyer starts a payment from someone's trust page. */
  seller: z.string().max(60).optional(),
});

/** Looks a request up by the code printed under its QR code. */
export const GET = handle(async (request: Request) => {
  await enforceLimit(`intent-code:${clientIp(request)}`, 20, 60);
  const code = shortCodeFromMemo(new URL(request.url).searchParams.get("code"));
  const intent = code ? await getIntentByShortCode(await getDb(), code) : null;
  if (!intent) throw new ApiError("not_found", "request_not_found");
  return Response.json({ id: intent.id });
});

export const POST = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  await enforceLimit(`intent:${viewer.id}`, 30, 600);
  const input = await readJson(request, body);
  const db = await getDb();
  const seller = input.seller ? await findUserByUsername(db, input.seller) : viewer;
  if (!seller) throw new ApiError("not_found", "user_not_found");
  const intent = await createIntent(db, seller, { ...input, creator: viewer });
  return Response.json(await viewIntent(db, intent, { viewer }), { status: 201 });
});
