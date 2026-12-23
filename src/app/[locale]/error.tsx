"use client";

import { useEffect } from "react";
import { Failed } from "@/components/states";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col">
      <Failed error={error} retry={reset} />
    </div>
  );
}
