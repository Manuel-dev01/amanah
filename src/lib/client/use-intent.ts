"use client";

import { useCallback, useEffect, useState } from "react";
import type { BuyerStage } from "@/lib/intents/service";
import type { IntentView } from "@/lib/intents/view";
import { api, ApiFailure } from "./api";

const POLL_MS = 3000;
/** Repeated so the seller's screen knows the buyer is still there. */
const STAGE_MS = 40_000;

/** So many looks in a row failed that the screen should say so. */
const LOST_AFTER = 2;

/** Two people handing something over answer within minutes, so stop after a while. */
const ANSWER_MS = 20 * 60_000;

const isFinished = ({ status }: IntentView) => status === "paid" || status === "cancelled";
/** Paid, but the buyer hasn't said yet whether it arrived. */
const isUnanswered = ({ trade }: IntentView) => Boolean(trade?.counted && !trade.buyerSaid);

/**
 * Follows a payment request until it is paid. Pauses while hidden. `check` looks
 * straight away, for people who don't want to wait for the next turn. With
 * `answer` it goes on a little longer, until the buyer says it arrived.
 */
export function useIntent(initial: IntentView, { answer = false }: { answer?: boolean } = {}) {
  const [intent, setIntent] = useState(initial);
  const [failures, setFailures] = useState(0);
  const { id } = initial;
  const [gaveUp, setGaveUp] = useState(false);
  const finished = isFinished(intent) && !(answer && !gaveUp && isUnanswered(intent));
  const openedFinished = isFinished(initial);

  const load = useCallback(
    (signal?: AbortSignal) => api<IntentView>(`/api/intents/${id}`, { signal }),
    [id],
  );
  const check = useCallback(async () => {
    const next = await load();
    setIntent(next);
    setFailures(0);
    return next;
  }, [load]);

  const waitingForAnswer = answer && isFinished(intent) && !finished;
  useEffect(() => {
    if (!waitingForAnswer) return;
    const timer = setTimeout(() => setGaveUp(true), ANSWER_MS);
    return () => clearTimeout(timer);
  }, [waitingForAnswer]);

  useEffect(() => {
    let controller = new AbortController();
    if (finished) {
      // Opened after it was paid: only a signed-in look says whose trade it was.
      if (openedFinished)
        load(controller.signal).then(
          (next) => !controller.signal.aborted && setIntent(next),
          () => {},
        );
      return () => controller.abort();
    }
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const { signal } = controller;
      if (!document.hidden) {
        try {
          const next = await load(signal);
          if (signal.aborted) return;
          setIntent(next);
          setFailures(0);
        } catch (error) {
          // A dropped connection just means trying again on the next tick.
          if (!(error instanceof ApiFailure)) throw error;
          if (signal.aborted) return;
          setFailures((count) => count + 1);
        }
      }
      if (!signal.aborted) timer = setTimeout(tick, POLL_MS);
    };
    // Coming back from the wallet app should show the result straight away.
    const onVisible = () => {
      if (document.hidden) return;
      // One look at a time: a request from before the wallet may be stuck.
      controller.abort();
      controller = new AbortController();
      clearTimeout(timer);
      void tick();
    };
    // The server-rendered page doesn't know who is looking, so ask right away.
    void tick();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [load, finished, openedFinished]);

  return { intent, check, lost: failures >= LOST_AFTER };
}

/** Lets the seller see that their buyer is reading, or paying. */
export function useBuyerStage(id: string, stage: BuyerStage | null) {
  useEffect(() => {
    if (!stage) return;
    const tell = () =>
      // Only a courtesy: paying works the same if this never arrives.
      api(`/api/intents/${id}/stage`, { method: "POST", json: { stage } }).catch(() => {});
    void tell();
    const timer = setInterval(tell, STAGE_MS);
    return () => clearInterval(timer);
  }, [id, stage]);
}
