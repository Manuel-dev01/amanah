import { z } from "zod";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { walletStatus } from "@/lib/payments/service";
import { setPayoutAddress } from "@/lib/payments/wallet";

export const GET = handle(async (request: Request) =>
  Response.json(walletStatus(await requireViewer(request))),
);

const Body = z.object({ payout: z.string().trim().toUpperCase().max(100).nullable() });

/** The address someone wants to be paid at, before they have linked a wallet. */
export const PUT = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  await enforceLimit(`payout:${viewer.id}`, 20, 3600);
  const { payout } = await readJson(request, Body);
  // Made-up people have wallets that no blockchain knows.
  const seenOn = devPersonasEnabled() ? async () => new Date() : undefined;
  return Response.json(walletStatus(await setPayoutAddress(await getDb(), viewer, payout, seenOn)));
});
