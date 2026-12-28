"use client";

import { useState } from "react";

/** True once a number went up while the screen was open: someone really joined. */
export function useGrew(count: number): boolean {
  const [first] = useState(count);
  return count > first;
}
