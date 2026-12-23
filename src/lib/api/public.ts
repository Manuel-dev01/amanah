import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { isIntentId } from "@/lib/intents/codes";
import { createIntent } from "@/lib/intents/service";
import { refreshIntent, viewIntent } from "@/lib/intents/view";
import { PI_NETWORK } from "@/lib/pi/network";
import { siteUrl } from "@/lib/site";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";
import { ApiError } from "./errors";

/** Shared by the REST API and the MCP server, so the two can't drift apart. */

export const usernameSchema = z
  .string()
  .regex(/^[A-Za-z0-9_.-]{1,60}$/)
  .describe("Pi username, without @");

export const createIntentSchema = z.object({
  seller: usernameSchema,
  amount: z
    .string()
    .regex(/^\d{1,12}(\.\d{1,7})?$/)
    .describe('Amount in Pi as a decimal string, for example "12.5"'),
  item: z.string().max(80).optional().describe("What is being paid for"),
});

export async function getTrust(db: Db, username: string) {
  const user = await findUserByUsername(db, username);
  if (!user) throw new ApiError("not_found", "user_not_found");
  return {
    ...(await publicTrust(db, user)),
    network: PI_NETWORK,
    url: `${siteUrl()}/u/${user.username}`,
  };
}

export async function createPublicIntent(db: Db, input: z.infer<typeof createIntentSchema>) {
  const seller = await findUserByUsername(db, input.seller);
  if (!seller) throw new ApiError("not_found", "seller_not_found");
  const intent = await createIntent(db, seller, { ...input, via: "api" });
  return publicIntent(await viewIntent(db, intent));
}

export async function getPublicIntent(db: Db, id: string) {
  const intent = isIntentId(id) ? await refreshIntent(db, id) : null;
  if (!intent) throw new ApiError("not_found", "request_not_found");
  return publicIntent(await viewIntent(db, intent));
}

function publicIntent(view: Awaited<ReturnType<typeof viewIntent>>) {
  return {
    id: view.id,
    status: view.status,
    amount: view.amount,
    item: view.item,
    pay_to: view.sellerWallet,
    memo: view.memo,
    expires_at: view.expiresAt,
    pay_url: `${siteUrl()}/i/${view.id}`,
    seller: view.seller,
  };
}
