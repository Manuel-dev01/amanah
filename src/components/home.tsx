"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { useViewer } from "@/lib/client/session";
import { insidePiApp } from "@/lib/pi/sdk";
import { Loading } from "./states";

// Most people here only read the landing page, so the app comes separately.
const Dashboard = dynamic(() => import("./dashboard").then((m) => m.Dashboard), {
  ssr: false,
  loading: () => <Loading />,
});
const NewHere = dynamic(() => import("./new-here").then((m) => m.NewHere), {
  ssr: false,
  loading: () => <Loading />,
});

/**
 * One address, three visitors: a signed-in person gets their record, someone
 * new in the Pi Sandbox gets the first steps, and any other browser the landing
 * page, which is what the server renders. Pi Browser gets `PiHome` instead.
 */
export function Home({ landing }: { landing: ReactNode }) {
  const viewer = useViewer();
  if (viewer) return <Dashboard key={viewer} username={viewer} />;
  if (viewer === null && insidePiApp()) return <NewHere />;
  return landing;
}
