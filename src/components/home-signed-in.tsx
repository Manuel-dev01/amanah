"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { useViewer } from "@/lib/client/session";
import { SignInCard } from "./sign-in-gate";
import { Loading } from "./states";

// Loaded only once someone is signed in, to keep the first visit light.
const Dashboard = dynamic(() => import("./dashboard").then((m) => m.Dashboard), {
  ssr: false,
  loading: () => <Loading />,
});

/** Shows the dashboard to signed-in people and `children` to everyone else. */
export function HomeSignedIn({ children }: { children: ReactNode }) {
  const viewer = useViewer();
  if (viewer) return <Dashboard key={viewer} />;
  return (
    <div className="space-y-10">
      {children}
      {viewer === null && <SignInCard />}
    </div>
  );
}
