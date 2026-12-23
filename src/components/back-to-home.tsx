"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { insidePiApp } from "@/lib/pi/sdk";

/** Someone opened Pi Browser's start page in another browser. */
export function BackToHome() {
  const router = useRouter();
  useEffect(() => {
    if (!insidePiApp()) router.replace("/");
  }, [router]);
  return null;
}
