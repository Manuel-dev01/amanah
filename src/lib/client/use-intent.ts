"use client";

import { useEffect, useState } from "react";
import type { IntentView } from "@/lib/intents/view";
import { api, ApiFailure } from "./api";

const POLL_MS = 3000;

/** Follows a payment request until it is paid. Pauses while hidden. */
export function useIntent(initial: IntentView): IntentView {
  const [intent, setIntent] = useState(initial);
  const { id } = initial;
  const finished = intent.status === "paid" || intent.status === "cancelled";

  useEffect(() => {
    if (finished) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (!document.hidden) {
        try {
          const next = await api<IntentView>(`/api/intents/${id}`, { signal: controller.signal });
          if (!controller.signal.aborted) setIntent(next);
        } catch (error) {
          // A dropped connection just means trying again on the next tick.
          if (!(error instanceof ApiFailure)) throw error;
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(tick, POLL_MS);
    };
    // Coming back from the wallet app should show the result straight away.
    const onVisible = () => {
      if (document.hidden) return;
      clearTimeout(timer);
      void tick();
    };
    timer = setTimeout(tick, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id, finished]);

  return intent;
}
