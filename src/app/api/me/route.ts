import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { withinLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { checkIntents, recentTrades, watchableIntents } from "@/lib/intents/service";
import { publicTrust } from "@/lib/trust/service";
import { deleteUser, setCity } from "@/lib/users/service";

export const GET = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const db = await getDb();
  // Catches payments that arrived after the seller closed the QR screen.
  if (await withinLimit(`me-watch:${viewer.id}`, 1, 10)) {
    await checkIntents(db, await watchableIntents(db, { sellerId: viewer.id, limit: 50 }));
  }
  const [trust, trades] = await Promise.all([publicTrust(db, viewer), recentTrades(db, viewer.id)]);
  return Response.json({
    trust,
    trades,
    hasWallet: viewer.walletAddress !== null,
    city: viewer.city,
  });
});

export const PATCH = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const { city } = await readJson(request, z.object({ city: z.string().trim().max(60) }));
  await setCity(await getDb(), viewer, city || null);
  return Response.json({ city: city || null });
});

export const DELETE = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  await deleteUser(await getDb(), viewer);
  return Response.json({ deleted: true });
});
