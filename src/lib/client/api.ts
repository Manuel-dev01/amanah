"use client";

import { DEV_PERSONA_HEADER } from "@/lib/auth/dev-persona";
import { getPersona } from "./persona";
import { getSession, setSession } from "./session";

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(reason);
    this.name = "ApiFailure";
  }
}

/** A weak connection can leave a request hanging for minutes. */
const READ_MS = 20_000;
const WRITE_MS = 45_000;

/** Who is asking. For the few requests that don't bring back JSON. */
export function credentials(headers = new Headers()): Headers {
  const persona = getPersona();
  const session = getSession();
  if (persona) headers.set(DEV_PERSONA_HEADER, persona);
  else if (session) headers.set("authorization", `Bearer ${session.token}`);
  return headers;
}

/**
 * Every call to our API goes through here, so credentials are attached in one
 * place. A bearer token, never a cookie: iOS blocks those inside the Pi Browser
 * frame. Gives up after `timeout`, so no screen waits for ever.
 */
export async function api<T>(
  path: string,
  { json, timeout, signal, ...init }: RequestInit & { json?: unknown; timeout?: number } = {},
): Promise<T> {
  const headers = credentials(new Headers(init.headers));
  const session = getSession();
  if (json !== undefined) headers.set("content-type", "application/json");

  // By hand, because AbortSignal.any is missing in older phone browsers.
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop);
  const reading = (init.method ?? "GET") === "GET";
  const timer = setTimeout(stop, timeout ?? (reading ? READ_MS : WRITE_MS));

  let response: Response;
  let body: unknown;
  try {
    response = await fetch(path, {
      // Also so that calls to one address don't queue up behind a slow one, as
      // browsers make them do when the answer might be kept.
      cache: "no-store",
      ...init,
      headers,
      body: json === undefined ? init.body : JSON.stringify(json),
      signal: controller.signal,
    });
    body = await response.json().catch(() => undefined);
  } catch {
    throw new ApiFailure(0, "network");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
  // Half an answer, or a page from someone else's Wi-Fi: not from us.
  if (response.ok && body === undefined) throw new ApiFailure(0, "network");
  if (!response.ok) {
    const reason = (body as { reason?: unknown } | null)?.reason;
    // Only if nobody signed in again while this request was in flight.
    if (reason === "session_expired" && getSession()?.token === session?.token) setSession(null);
    throw new ApiFailure(response.status, typeof reason === "string" ? reason : "internal");
  }
  return body as T;
}
