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

/**
 * Every call to our API goes through here, so credentials are attached in one
 * place. A bearer token, never a cookie: iOS blocks those inside the Pi Browser
 * frame.
 */
export async function api<T>(
  path: string,
  { json, ...init }: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const persona = getPersona();
  const session = getSession();
  if (persona) headers.set(DEV_PERSONA_HEADER, persona);
  else if (session) headers.set("authorization", `Bearer ${session.token}`);
  if (json !== undefined) headers.set("content-type", "application/json");

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers,
      body: json === undefined ? init.body : JSON.stringify(json),
    });
  } catch {
    throw new ApiFailure(0, "network");
  }
  const body = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const reason = (body as { reason?: unknown } | null)?.reason;
    // Only if nobody signed in again while this request was in flight.
    if (reason === "session_expired" && getSession()?.token === session?.token) setSession(null);
    throw new ApiFailure(response.status, typeof reason === "string" ? reason : "internal");
  }
  return body as T;
}
