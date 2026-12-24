"use client";

import type { ReactNode } from "react";
import { useViewer } from "@/lib/client/session";
import { insidePiApp } from "@/lib/pi/sdk";
import { Dashboard } from "./dashboard";
import { NewHere } from "./new-here";

/**
 * The start page in Pi Browser. Both screens come with the page: they are small,
 * and fetching one afterwards costs a slow phone another round trip.
 */
export function PiHome({ splash }: { splash: ReactNode }) {
  const viewer = useViewer();
  if (viewer) return <Dashboard key={viewer} username={viewer} />;
  if (viewer === null && insidePiApp()) return <NewHere />;
  return splash;
}
