import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { isPro } from "@/lib/payments/pro";
import { renewalOf, renewalPlan } from "@/lib/payments/renewal";
import { paymentsOpen } from "@/lib/payments/service";
import type { Renewal, RenewalPlan } from "@/lib/payments/terms";
import { chooseAddress, shopAddress, type ShopAddress } from "@/lib/shops/service";
import { salesNumbers, type SalesNumbers } from "@/lib/sales/service";

export interface ProStatus {
  /** When it ends, or null for someone who doesn't have it. */
  until: string | null;
  open: boolean;
  /** How to make Pro renew by itself, where that's possible. */
  plan: RenewalPlan | null;
  /** The wallet it would be paid from. */
  wallet: string | null;
  renewal: Renewal | null;
  /** Only for Pro. */
  sales: SalesNumbers | null;
  /** Stays with its owner after Pro ends. */
  shop: ShopAddress | null;
}

export const GET = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const db = await getDb();
  const pro = isPro(viewer);
  return Response.json({
    until: pro ? viewer.proUntil!.toISOString() : null,
    open: paymentsOpen(),
    plan: await renewalPlan(),
    wallet: viewer.walletAddress,
    renewal: await renewalOf(db, viewer),
    sales: pro ? await salesNumbers(db, viewer) : null,
    shop: await shopAddress(db, viewer),
  } satisfies ProStatus);
});

/** Chooses the shop's address. */
export const PATCH = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  await enforceLimit(`address:${viewer.id}`, 30, 3600);
  const { address } = await readJson(request, z.object({ address: z.string().max(100) }));
  const db = await getDb();
  await chooseAddress(db, viewer, address);
  return Response.json(await shopAddress(db, viewer));
});
