"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { getSession, useViewer } from "@/lib/client/session";
import { hasStarted } from "@/lib/client/started";
import { insidePiApp } from "@/lib/pi/sdk";
import { Loading } from "./states";

// Each visitor sees one of these, so nobody downloads the others.
const loadDashboard = () => import("./dashboard").then((m) => m.Dashboard);
const loadFirstSteps = () => import("./first-steps").then((m) => m.FirstSteps);
const loadSignIn = () => import("./sign-in-gate").then((m) => m.SignInScreen);

// Starts the download before React does, which saves a round trip.
if (typeof window !== "undefined" && insidePiApp()) {
  void (getSession() ? loadDashboard() : hasStarted() ? loadSignIn() : loadFirstSteps()).catch(
    () => {}, // The real import below reports it.
  );
}

const Dashboard = dynamic(loadDashboard, {
  ssr: false,
  loading: () => <Loading />,
});
const FirstSteps = dynamic(loadFirstSteps, {
  ssr: false,
  loading: () => <Loading />,
});
const SignInScreen = dynamic(loadSignIn, {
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
