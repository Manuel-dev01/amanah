import { after } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { locales } from "@/i18n/routing";
import { handle, readJson } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { bearerSession, endSession, startSession } from "@/lib/auth/session";
import { walletFirstSeen } from "@/lib/chain/horizon";
import { getDb, schema } from "@/lib/db";
import { identifyPioneer } from "@/lib/pi/identity";

const Body = z.object({
  accessToken: z.string().min(1).max(4000),
  locale: z.enum(locales),
});

/** Swaps a Pi access token for an Amanah session. */
export const POST = handle(async (request: Request) => {
  // High on purpose: mobile networks put many people behind one address.
  await enforceLimit(`auth-ip:${clientIp(request)}`, 120, 60);
  const { accessToken, locale } = await readJson(request, Body);
  const identity = await identifyPioneer(accessToken);
  const db = await getDb();
  const { token, user } = await startSession(db, identity, locale);

  const wallet = user.walletAddress;
  if (wallet && !user.walletFirstSeenAt) {
    // Not worth making anyone wait for. If it fails, the next sign-in retries.
    after(async () => {
      try {
        const seen = await walletFirstSeen(wallet);
        if (seen) {
          await db
            .update(schema.users)
            .set({ walletFirstSeenAt: seen })
            .where(eq(schema.users.walletAddress, wallet));
        }
      } catch (error) {
        console.warn("[auth] wallet age lookup failed", error);
      }
    });
  }
  return Response.json({ token, username: user.username });
});

export const DELETE = handle(async (request: Request) => {
  const token = bearerSession(request);
  if (token) await endSession(await getDb(), token);
  return Response.json({ signedOut: true });
});
