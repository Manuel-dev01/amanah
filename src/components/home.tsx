"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useViewer } from "@/lib/client/session";
import { hasStarted } from "@/lib/client/started";
import { insidePiApp } from "@/lib/pi/sdk";
import { Loading } from "./states";

// Each visitor sees one of these, so nobody downloads the others.
const Dashboard = dynamic(() => import("./dashboard").then((m) => m.Dashboard), {
  ssr: false,
  loading: () => <Loading />,
});
const FirstSteps = dynamic(() => import("./first-steps").then((m) => m.FirstSteps), {
  ssr: false,
  loading: () => <Loading />,
});
const SignInScreen = dynamic(() => import("./sign-in-gate").then((m) => m.SignInScreen), {
  ssr: false,
  loading: () => <Loading />,
});

/**
 * One address, three visitors: a signed-in person gets their record, someone
 * new in Pi Browser gets the first steps, and any other browser the landing
 * page. The landing page is what the server renders.
 */
export function Home({ landing }: { landing: ReactNode }) {
  const viewer = useViewer();
  if (viewer) return <Dashboard key={viewer} username={viewer} />;
  if (viewer === null && insidePiApp()) return <NewHere />;
  return landing;
}

function NewHere() {
  const [started, setStarted] = useState(hasStarted);
  return started ? (
    <SignInScreen onBack={() => setStarted(false)} />
  ) : (
    <FirstSteps onDone={() => setStarted(true)} />
  );
}
