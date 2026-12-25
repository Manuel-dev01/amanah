import { z } from "zod";
import { handle, readJson } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db";
import { locales } from "@/i18n/routing";
import { checkForScam } from "@/lib/shield/service";

export const maxDuration = 90;

// The client shrinks screenshots first. Vercel rejects bodies over 4.5 MB.
const MAX_IMAGE_BASE64 = 1_400_000;

const body = z
  .object({
    text: z.string().max(12_000).default(""),
    images: z
      .array(
        z.object({
          mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
          data: z.base64().max(MAX_IMAGE_BASE64),
        }),
      )
      .max(3)
      .default([]),
    locale: z.enum(locales),
    askAi: z.boolean().default(false),
    counterparty: z.string().max(60).optional(),
  })
  .refine((v) => v.text.trim() !== "" || v.images.length > 0, { path: ["text"] });

export const POST = handle(async (request: Request) => {
  const viewer = await getViewer(request);
  // Signed-in people have their own, since many can share one address.
  await enforceLimit(
    viewer ? `shield-user:${viewer.id}` : `shield-ip:${clientIp(request)}`,
    30,
    600,
  );
  const input = await readJson(request, body);
  return Response.json(await checkForScam(await getDb(), viewer, input));
});
