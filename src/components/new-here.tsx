"use client";

import { useState } from "react";
import { hasStarted } from "@/lib/client/started";
import { FirstSteps } from "./first-steps";
import { SignInScreen } from "./sign-in-gate";

/** Someone in Pi Browser who isn't signed in: the first steps once, then sign-in. */
export function NewHere() {
  const [started, setStarted] = useState(hasStarted);
  return started ? (
    <SignInScreen onBack={() => setStarted(false)} />
  ) : (
    <FirstSteps onDone={() => setStarted(true)} />
  );
}
