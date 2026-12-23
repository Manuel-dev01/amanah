import { z } from "zod";
import { aiConfigured } from "@/lib/ai";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { jpeg } from "@/lib/api/fields";
import { enforceLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { draftListing } from "@/lib/listings/copilot";
import { comparablePrices } from "@/lib/listings/service";
import { redactSecrets } from "@/lib/shield/redact";

export const maxDuration = 60;

const Input = z
  .object({
    words: z.string().trim().max(500),
    photo: jpeg(400_000).nullish(),
    locale: z.enum(["en", "vi", "id"]),
  })
  .refine((input) => input.words !== "" || input.photo);

/** Listing copilot. Returns a draft for the seller to edit; publishes nothing. */
export const POST = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const { words, photo, locale } = await readJson(request, Input);
  if (!aiConfigured()) throw new ApiError("not_configured", "copilot_unavailable");
  await enforceLimit(`copilot:${viewer.id}`, 20, 86_400);
  const draft = await draftListing({
    words: redactSecrets(words).text,
    photo: photo ?? null,
    language: locale,
    comparables: await comparablePrices(await getDb(), viewer.id),
  });
  if (!draft) throw new ApiError("upstream_unavailable", "copilot_unavailable");
  return Response.json(draft);
});
