"use client";

import { useEffect } from "react";
import { rememberInvite } from "@/lib/client/invite";
import { getSession } from "@/lib/client/session";

/** A buyer who joins after opening someone's page counts as brought by them. */
export function RememberInvite({
  username,
  explicit = false,
}: {
  username: string;
  explicit?: boolean;
}) {
  useEffect(() => {
    if (!getSession()) rememberInvite(username, explicit);
  }, [username, explicit]);
  return null;
}
