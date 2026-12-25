import { z } from "zod";

export type ApiErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "invalid_request"
  | "conflict"
  | "rate_limited"
  | "upstream_unavailable"
  | "not_configured"
  | "internal";

const STATUS: Record<ApiErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  invalid_request: 400,
  conflict: 409,
  rate_limited: 429,
  upstream_unavailable: 502,
  not_configured: 503,
  internal: 500,
};

/** An error that is safe to show a caller. `reason` is a stable machine code. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly reason: string = code,
    readonly retryAfter?: number,
  ) {
    super(reason);
    this.name = "ApiError";
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof z.ZodError) {
    const field = error.issues[0]?.path.join(".");
    return Response.json(
      { error: "invalid_request", reason: field ? `invalid_${field}` : "invalid_body" },
      { status: 400 },
    );
  }
  if (error instanceof ApiError) {
    return Response.json(
      { error: error.code, reason: error.reason },
      {
        status: STATUS[error.code],
        headers: error.retryAfter ? { "retry-after": String(error.retryAfter) } : undefined,
      },
    );
  }
  console.error("[api] unhandled error", error);
  return Response.json({ error: "internal", reason: "internal" }, { status: 500 });
}

/** Wraps a route handler so thrown errors become consistent JSON. */
export function handle<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/**
 * The same for addresses that any website may call. Without the header on
 * errors too, a page in a browser couldn't tell why something was refused.
 */
export function handlePublic<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    const response = await handle(handler)(...args);
    if (response.ok || response.headers.has("access-control-allow-origin")) return response;
    const headers = new Headers(response.headers);
    headers.set("access-control-allow-origin", "*");
    headers.set("access-control-expose-headers", "Retry-After");
    return new Response(response.body, { status: response.status, headers });
  };
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError("invalid_request", "invalid_json");
  }
  return schema.parse(body);
}
