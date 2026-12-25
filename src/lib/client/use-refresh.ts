"use client";

import { useEffect } from "react";

/** Loads now, and again when someone comes back to the page or gets online. */
export function useRefresh(load: () => unknown) {
  useEffect(() => {
    void load();
    const again = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("online", again);
    };
  }, [load]);
}
