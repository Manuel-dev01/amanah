"use client";

const KEY = "amanah.started";

/** Whether this person has been through the first steps on this device. */
export function hasStarted(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function markStarted() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Storage is blocked in some frames. They just see the steps again.
  }
}
