import { describe, expect, it } from "vitest";
import { biggerThanAny, rangeOf, sizeStep, stepsOf } from "./sizes";

describe("sale sizes", () => {
  it("puts an amount in its range", () => {
    expect(rangeOf(sizeStep(0.1))).toEqual({ from: 0.1, to: 1 });
    expect(rangeOf(sizeStep(49.99))).toEqual({ from: 10, to: 50 });
    expect(rangeOf(sizeStep(50))).toEqual({ from: 50, to: 100 });
    expect(rangeOf(sizeStep(123_456))).toEqual({ from: 10_000, to: null });
  });

  it("takes the middle and the largest", () => {
    const { usual, largest } = stepsOf([12, 700, 15, 20, 3]);
    expect(rangeOf(usual)).toEqual({ from: 10, to: 50 });
    expect(rangeOf(largest)).toEqual({ from: 500, to: 1_000 });
  });

  it("warns only above everything sold so far", () => {
    const sizes = { usual: { from: 10, to: 50 }, largest: { from: 50, to: 100 } };
    expect(biggerThanAny("100", sizes)).toBe(false);
    expect(biggerThanAny("100.5", sizes)).toBe(true);
    expect(biggerThanAny("9000", null)).toBe(false);
    expect(biggerThanAny("90000", { ...sizes, largest: { from: 10_000, to: null } })).toBe(false);
  });
});
