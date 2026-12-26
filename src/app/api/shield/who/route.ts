import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { lookUp } from "@/lib/shield/who";

const body = z.union([
  z.strictObject({ name: z.string().min(1).max(60) }),
  z.strictObject({ wallet: z.string().min(1).max(60) }),
]);

/** Works without signing in, like the public records. */
export const POST = handle(async (request: Request) => {
  const viewer = await getViewer(request);
  await enforceLimit(viewer ? `who-user:${viewer.id}` : `who-ip:${clientIp(request)}`, 30, 600);
  return Response.json(await lookUp(await getDb(), await readJson(request, body)));
});
