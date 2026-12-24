import { handle } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { isPro } from "@/lib/payments/pro";
import { paymentsOpen } from "@/lib/payments/service";
import { salesNumbers, type SalesNumbers } from "@/lib/sales/service";

export interface ProStatus {
  /** When it ends, or null for someone who doesn't have it. */
  until: string | null;
  open: boolean;
  /** Only for Pro. */
  sales: SalesNumbers | null;
}

export const GET = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const pro = isPro(viewer);
  return Response.json({
    until: pro ? viewer.proUntil!.toISOString() : null,
    open: paymentsOpen(),
    sales: pro ? await salesNumbers(await getDb(), viewer) : null,
  } satisfies ProStatus);
});
