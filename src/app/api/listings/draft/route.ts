import { z } from "zod";
import { aiConfigured } from "@/lib/ai";
import { ApiError, handle, readJson } from "@/lib/api/errors";
import { jpeg } from "@/lib/api/fields";
import { withinLimit } from "@/lib/api/rate-limit";
import { requireViewer } from "@/lib/auth/viewer";
import { LANGUAGE_IN_ENGLISH } from "@/i18n/languages";
import { locales } from "@/i18n/routing";
import { draftListing } from "@/lib/listings/copilot";
import { redactSecrets } from "@/lib/shield/redact";

export const maxDuration = 60;

const Input = z
  .object({
    words: z.string().trim().max(500),
    photo: jpeg(400_000).nullish(),
    locale: z.enum(locales),
  })
  .refine((input) => input.words !== "" || input.photo);

/** Listing copilot. Returns a draft for the seller to edit; publishes nothing. */
export const POST = handle(async (request: Request) => {
  const viewer = await requireViewer(request);
  const { words, photo, locale } = await readJson(request, Input);
  if (!aiConfigured()) throw new ApiError("not_configured", "copilot_unavailable");
  if (!(await withinLimit(`copilot:${viewer.id}`, 20, 86_400))) {
    throw new ApiError("rate_limited", "copilot_limit", 86_400);
  }
  const draft = await draftListing({
    words: redactSecrets(words).text,
    photo: photo ?? null,
    language: LANGUAGE_IN_ENGLISH[locale],
  });
  if (!draft) throw new ApiError("upstream_unavailable", "copilot_unavailable");
  return Response.json(draft);
});
