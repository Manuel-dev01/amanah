import { handle } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { walletStatus } from "@/lib/payments/service";

export const GET = handle(async (request: Request) =>
  Response.json(walletStatus(await requireViewer(request))),
);
