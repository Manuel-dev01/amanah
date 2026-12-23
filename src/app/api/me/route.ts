import { handle } from "@/lib/api/errors";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { recentTrades } from "@/lib/intents/service";
import { publicTrust } from "@/lib/trust/service";

export const GET = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const db = await getDb();
  const [trust, trades] = await Promise.all([publicTrust(db, viewer), recentTrades(db, viewer.id)]);
  return Response.json({ trust, trades, hasWallet: viewer.walletAddress !== null });
});
