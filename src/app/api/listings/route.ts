import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { jpeg } from "@/lib/api/fields";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { createListing, myListings } from "@/lib/listings/service";

const Input = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500),
  price: z.string().max(30),
  photo: jpeg(400_000).nullish(),
});

export const GET = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  return Response.json(await myListings(await getDb(), viewer));
});

export const POST = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  await enforceLimit(`listing:${viewer.id}`, 30, 3600);
  const input = await readJson(request, Input);
  const db = await getDb();
  await createListing(db, viewer, input);
  return Response.json(await myListings(db, viewer), { status: 201 });
});
