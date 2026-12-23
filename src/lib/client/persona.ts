"use client";

import { useSyncExternalStore } from "react";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";

/** Which seeded test user is active. Always null outside local development. */
const KEY = "amanah.dev-persona";
const listeners = new Set<() => void>();

export function getPersona(): string | null {
  if (!devPersonasEnabled() || typeof window === "undefined") return null;
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setPersona(username: string | null) {
  try {
    if (username) localStorage.setItem(KEY, username);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked in an embedded frame. The choice just won't stick.
  }
  listeners.forEach((notify) => notify());
}

export function subscribePersona(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** `undefined` while the server-rendered page is still hydrating. */
export function usePersona(): string | null | undefined {
  return useSyncExternalStore<string | null | undefined>(
    subscribePersona,
    getPersona,
    () => undefined,
  );
}
