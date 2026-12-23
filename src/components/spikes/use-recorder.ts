"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { scrub } from "@/lib/spikes/scrub";

export interface LogEntry {
  key: number;
  at: string;
  spike: string;
  step: string;
  outcome: "ok" | "error" | "info";
  durationMs: number;
  detail: unknown;
  saved: boolean | null;
}

/** Times each step, shows it on screen and saves it to the database. */
export function useRecorder(runId: string) {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const nextKey = useRef(0);

  const log = useCallback(
    (spike: string, step: string, outcome: LogEntry["outcome"], raw: unknown, durationMs = 0) => {
      const key = nextKey.current++;
      const detail = scrub(raw);
      const at = new Date().toISOString();
      const entry = { key, at, spike, step, outcome, durationMs, detail, saved: null };
      setEntries((all) => [...all, entry]);
      const mark = (saved: boolean) =>
        setEntries((all) => all.map((e) => (e.key === key ? { ...e, saved } : e)));
      api("/api/spikes/log", {
        method: "POST",
        json: { runId, spike, step, outcome, durationMs, detail, device: navigator.userAgent },
      }).then(
        () => mark(true),
        () => mark(false),
      );
    },
    [runId],
  );

  /** Runs one step. Rethrows, so a sequence stops at the first failure. */
  const step = useCallback(
    async <T>(spike: string, name: string, work: () => Promise<T>): Promise<T> => {
      const start = performance.now();
      const elapsed = () => Math.round(performance.now() - start);
      try {
        const result = await work();
        log(spike, name, "ok", result, elapsed());
        return result;
      } catch (error) {
        log(spike, name, "error", error, elapsed());
        throw error;
      }
    },
    [log],
  );

  // Pi's embed can fail silently on a blocked request, so record those too.
  useEffect(() => {
    const onViolation = (event: SecurityPolicyViolationEvent) =>
      log("CSP", "blocked request", "error", {
        directive: event.effectiveDirective,
        blocked: event.blockedURI,
      });
    document.addEventListener("securitypolicyviolation", onViolation);
    return () => document.removeEventListener("securitypolicyviolation", onViolation);
  }, [log]);

  return { entries, log, step };
}
