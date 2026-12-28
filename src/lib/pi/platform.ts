import "server-only";
import { z } from "zod";
import { ApiError } from "@/lib/api/errors";

const BASE = "https://api.minepi.com/v2";

export const hasPiApiKey = () => Boolean(process.env.PI_NETWORK_API_KEY);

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
  let left = items;
  // Pi turns the whole batch down when one person has had enough for today.
  for (let tries = 0; tries < 5 && left.length > 0; tries++) {
    const { accepted, overQuota } = await notify(left);
    if (accepted) return accepted;
    left = left.filter(({ user_uid }) => !overQuota.has(user_uid));
  }
  return [];
}

/** The uids in "Notification quota exceeded for users: <uid1>, <uid2>". */
export function overQuotaIn(message: string | undefined, sent: readonly string[]): Set<string> {
  if (!message || !/quota/i.test(message)) return new Set();
  const named = new Set(message.split(/[\s,;:"'<>[\]]+/));
  return new Set(sent.filter((uid) => named.has(uid)));
}

async function notify(
  items: PiNotification[],
): Promise<
  { accepted: string[]; overQuota?: undefined } | { accepted: null; overQuota: Set<string> }
> {
  const response = await fetch(`${BASE}/in_app_notifications/notify`, {
    method: "POST",
    headers: { authorization: `Key ${apiKey()}`, "content-type": "application/json" },
    body: JSON.stringify({ notifications: items }),
    signal: AbortSignal.timeout(15_000),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = z.object({ error: z.string() }).safeParse(body);
    if (response.status === 403) {
      const overQuota = overQuotaIn(
        JSON.stringify(body),
        items.map(({ user_uid }) => user_uid),
      );
      if (overQuota.size > 0) return { accepted: null, overQuota };
    }
    throw new ApiError(
      "upstream_unavailable",
      message.success ? `pi_${response.status}: ${message.data.error}` : `pi_${response.status}`,
    );
  }
  const delivered = z
    .object({ delivered_notifications: z.array(z.object({ user_uid: z.string() })) })
    .safeParse(body);
  return {
    accepted: delivered.success
      ? delivered.data.delivered_notifications.map((n) => n.user_uid)
      : [],
  };
}

async function piAsApp(method: "GET" | "POST", path: string, json?: object): Promise<unknown> {
  const key = apiKey();
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: { authorization: `Key ${key}`, "content-type": "application/json" },
      body: method === "POST" ? JSON.stringify(json ?? {}) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError("upstream_unavailable", "pi_unavailable");
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body;
  const reason = z.object({ error: z.string().max(80) }).safeParse(body).data?.error;
  console.warn(
    `[pi] ${method} ${path} answered ${response.status}: ${reason ?? "no reason given"}`,
  );
  if (response.status === 404) throw new ApiError("not_found", "payment_not_accepted");
  throw new ApiError("upstream_unavailable", "pi_unavailable");
}
/** Calls Pi as the app, with its API key. */
export const piGet = (path: string) => piAsApp("GET", path);
export const piPost = (path: string, json?: object) => piAsApp("POST", path, json);

/** Raw read with a user's access token. Never log the token. */
export async function piGetAsUser(path: string, accessToken: string) {
  const response = await fetch(`${BASE}${path}`, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
}
