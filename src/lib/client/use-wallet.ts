"use client";

import { useCallback, useEffect, useState } from "react";
import type { WalletStatus } from "@/lib/payments/terms";
import { api } from "./api";

/** The viewer's wallet, or undefined while loading and when it can't be read. */
export function useWallet() {
  const [wallet, setWallet] = useState<WalletStatus>();
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(() => {
    api<WalletStatus>("/api/wallet").then((status) => {
      setError(null);
      setWallet(status);
    }, setError);
  }, []);
  useEffect(reload, [reload]);
  return { wallet, error, reload };
}
