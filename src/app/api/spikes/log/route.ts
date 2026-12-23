import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { getDb, schema } from "@/lib/db";
import { PI_NETWORK } from "@/lib/pi/network";
import { scrub } from "@/lib/spikes/scrub";
import { guardSpikes } from "@/lib/spikes/server";

const Entry = z.object({
  runId: z.string().max(40),
  spike: z.string().max(10),
  step: z.string().max(80),
  outcome: z.enum(["ok", "error", "info"]),
  durationMs: z.number().int().min(0),
  device: z.string().max(400),
  detail: z.unknown(),
});

/** Write-only: results hold wallet addresses, so there is no public way to read them. */
export const POST = handle(async (request: Request) => {
  await guardSpikes(request);
  const entry = await readJson(request, Entry);
  const db = await getDb();
  await db
    .insert(schema.spikeLogs)
    .values({ ...entry, detail: scrub(entry.detail) ?? {}, network: PI_NETWORK });
  return Response.json({ ok: true });
});
