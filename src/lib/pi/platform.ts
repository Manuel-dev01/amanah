import "server-only";
import { z } from "zod";
import { ApiError } from "@/lib/api/errors";

const BASE = "https://api.minepi.com/v2";

function apiKey(): string {
  const key = process.env.PI_NETWORK_API_KEY;
  if (!key) throw new ApiError("not_configured", "pi_api_key_missing");
  return key;
}

export interface PiNotification {
  user_uid: string;
  title: string;
  body: string;
  /** Route inside the app to open. Must start with "/". */
  subroute: string;
}

const MAX_PER_REQUEST = 256;

/** Returns the uids Pi accepted. Delivery is best effort per user. */
export async function sendNotifications(items: PiNotification[]): Promise<string[]> {
  if (items.length === 0) return [];
  if (items.length > MAX_PER_REQUEST) throw new RangeError("At most 256 notifications per request");
  const response = await fetch(`${BASE}/in_app_notifications/notify`, {
    method: "POST",
    headers: { authorization: `Key ${apiKey()}`, "content-type": "application/json" },
    body: JSON.stringify({ notifications: items }),
    signal: AbortSignal.timeout(15_000),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = z.object({ error: z.string() }).safeParse(body);
    throw new ApiError(
      "upstream_unavailable",
      message.success ? `pi_${response.status}: ${message.data.error}` : `pi_${response.status}`,
    );
  }
  const delivered = z
    .object({ delivered_notifications: z.array(z.object({ user_uid: z.string() })) })
    .safeParse(body);
  return delivered.success ? delivered.data.delivered_notifications.map((n) => n.user_uid) : [];
}

/** Raw read with a user's access token. Used by the spike harness only. */
export async function piGetAsUser(path: string, accessToken: string) {
  const response = await fetch(`${BASE}${path}`, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
}
