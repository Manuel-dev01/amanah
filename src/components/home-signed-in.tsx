"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePersona } from "@/lib/client/persona";
import { Loading } from "./states";

// Loaded only once someone is signed in, to keep the first visit light.
const Dashboard = dynamic(() => import("./dashboard").then((m) => m.Dashboard), {
  ssr: false,
  loading: () => <Loading />,
});

/** Shows the dashboard to signed-in people and `children` to everyone else. */
export function HomeSignedIn({ children }: { children: ReactNode }) {
  const persona = usePersona();
  return persona ? <Dashboard key={persona} /> : <>{children}</>;
}
