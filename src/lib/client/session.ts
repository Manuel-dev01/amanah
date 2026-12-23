"use client";

import { useSyncExternalStore } from "react";
import { getPersona, subscribePersona } from "./persona";

/** The signed-in person on this device. The token is ours, not Pi's. */
export interface Session {
  token: string;
  username: string;
  /** When Pi last confirmed this person, in milliseconds. */
  confirmedAt: number;
}

const KEY = "amanah.session";
const listeners = new Set<() => void>();
/** Used when the embedding frame blocks storage: lasts until the page closes. */
let inMemory: Session | null = null;
let cache: { raw: string | null; session: Session | null } = { raw: null, session: null };

export function getSession(): Session | null {
  if (typeof window === "undefined") return null;
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return inMemory;
  }
  if (raw !== cache.raw) {
    let session: Session | null = null;
    try {
      const value = JSON.parse(raw ?? "null") as Partial<Session> | null;
      if (typeof value?.token === "string" && typeof value.username === "string") {
        session = {
          token: value.token,
          username: value.username,
          confirmedAt: Number(value.confirmedAt) || 0,
        };
      }
    } catch {
      // Unreadable: treat as signed out.
    }
    cache = { raw, session };
  }
  return cache.session ?? inMemory;
}

export function setSession(session: Session | null) {
  inMemory = null;
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {
    inMemory = session;
  }
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  const unsubscribePersona = subscribePersona(listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
    unsubscribePersona();
  };
}

/**
 * Username of whoever is signed in, null when signed out, `undefined` while
 * the server-rendered page is still hydrating.
 */
export function useViewer(): string | null | undefined {
  return useSyncExternalStore<string | null | undefined>(
    subscribe,
    () => getPersona() ?? getSession()?.username ?? null,
    () => undefined,
  );
}
