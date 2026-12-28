"use client";

import { useCallback, useEffect, useState } from "react";
import type { WalletStatus } from "@/lib/payments/terms";
import { api } from "./api";

/** The viewer's wallet, or undefined while loading and when it can't be read. */
export function useWallet() {
  const [wallet, setWallet] = useState<WalletStatus>();
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(
    () =>
      api<WalletStatus>("/api/wallet").then((status) => {
        setError(null);
        setWallet(status);
      }, setError),
    [],
  );
  useEffect(() => void reload(), [reload]);
  /** After connecting one, which already told us the address. */
  const connected = useCallback(
    (address: string) =>
      setWallet((old) => ({ open: true, ...old, address, payout: null, returning: false })),
    [],
  );
  return { wallet, error, reload, connected, setWallet };
}
