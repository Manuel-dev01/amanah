"use client";

import { DEV_PERSONA_HEADER } from "@/lib/auth/dev-persona";
import { getPersona } from "./persona";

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
 * place. Pi sign-in will add `Authorization: Bearer` here (never a cookie: iOS
 * blocks those inside the Pi Browser frame).
 */
export async function api<T>(
  path: string,
  { json, ...init }: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const persona = getPersona();
  if (persona) headers.set(DEV_PERSONA_HEADER, persona);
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
    throw new ApiFailure(response.status, typeof reason === "string" ? reason : "internal");
  }
  return body as T;
}
