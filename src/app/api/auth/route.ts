import { after } from "next/server";
import { z } from "zod";
import { locales } from "@/i18n/routing";
import { handle, readJson } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { bearerSession, endSession, startSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { identifyPioneer } from "@/lib/pi/identity";
import { rememberWalletAge } from "@/lib/payments/wallet";

const Body = z.object({
  accessToken: z.string().min(1).max(4000),
  locale: z.enum(locales),
  invitedBy: z.string().min(1).max(100).optional().catch(undefined),
});

/** Swaps a Pi access token for an Amanah session. */
export const POST = handle(async (request: Request) => {
  // High on purpose: mobile networks put many people behind one address.
  await enforceLimit(`auth-ip:${clientIp(request)}`, 120, 60);
  const { accessToken, locale, invitedBy } = await readJson(request, Body);
  const identity = await identifyPioneer(accessToken);
  const db = await getDb();
  const { token, user } = await startSession(db, identity, locale, new Date(), invitedBy);

  const wallet = user.walletAddress;
  if (wallet && !user.walletFirstSeenAt) {
    // Not worth making anyone wait for. If it fails, the next sign-in retries.
    after(() => rememberWalletAge(db, wallet));
  }
  return Response.json({ token, username: user.username });
});

export const DELETE = handle(async (request: Request) => {
  const token = bearerSession(request);
  if (token) await endSession(await getDb(), token);
  return Response.json({ signedOut: true });
});
