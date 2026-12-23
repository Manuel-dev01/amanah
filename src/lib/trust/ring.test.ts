import { describe, expect, it } from "vitest";
import { MAX_RING_DOTS, ringDots } from "./ring";

describe("ringDots", () => {
  it("draws exactly one dot per person until it is full", () => {
    for (const n of [0, 1, 14, 15, 37, MAX_RING_DOTS]) expect(ringDots(n).dots).toHaveLength(n);
    expect(ringDots(5000).dots).toHaveLength(MAX_RING_DOTS);
  });

  it("never moves an existing dot, never overlaps and stays on the canvas", () => {
    expect(ringDots(20).dots.slice(0, 19)).toEqual(ringDots(19).dots);
    const { dots } = ringDots(MAX_RING_DOTS);
    dots.forEach((a, i) => {
      expect(Math.max(a.x + a.r, a.y + a.r)).toBeLessThanOrEqual(200);
      expect(Math.min(a.x - a.r, a.y - a.r)).toBeGreaterThanOrEqual(0);
      for (const b of dots.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
      }
    });
  });

  it("shows an empty track for someone new", () => {
    expect(ringDots(0).tracks).toHaveLength(1);
  });
});
