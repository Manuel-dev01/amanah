"use client";

import { useRouter } from "@/i18n/navigation";
import { FirstSteps } from "./first-steps";

export function StartAgain() {
  const router = useRouter();
  return <FirstSteps onDone={() => router.push("/")} />;
}
