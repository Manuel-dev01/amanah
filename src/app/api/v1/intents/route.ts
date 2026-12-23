import { handle, readJson } from "@/lib/api/errors";
import { requireApiKey } from "@/lib/api/keys";
import { createIntentSchema, createPublicIntent } from "@/lib/api/public";
import { enforceLimit } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";

export const POST = handle(async (request: Request) => {
  const db = await getDb();
  const key = await requireApiKey(db, request);
  await enforceLimit(`v1-intent:${key.id}`, 60, 60);
  const input = await readJson(request, createIntentSchema);
  return Response.json(await createPublicIntent(db, input), { status: 201 });
});
