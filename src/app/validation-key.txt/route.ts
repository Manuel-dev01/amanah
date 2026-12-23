export const dynamic = "force-dynamic";

/** Proves to Pi that we control this address. The key lives in the project settings, never in git. */
export function GET() {
  const key = process.env.PI_VALIDATION_KEY?.trim();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
