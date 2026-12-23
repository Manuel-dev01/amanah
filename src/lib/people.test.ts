import { describe, expect, it } from "vitest";
import { drawFace, drawnPeople, drawPeople, MAX_DRAWN, peopleSvg, signHolders } from "./people";

/** Each drawn person has exactly one mouth. */
const mouths = (count: number, options = {}) => {
  const { mouths, added } = drawPeople(count, options);
  return (mouths + (added?.mouths ?? "")).split("M").length - 1;
};

describe("drawPeople", () => {
  it("draws one person per buyer, up to forty", () => {
    for (const n of [0, 1, 7, 8, 9, 23, MAX_DRAWN]) expect(mouths(n), String(n)).toBe(n);
  });

  it("stops growing past forty, so the number does the talking", () => {
    expect(drawnPeople(41)).toBe(24);
    expect(mouths(5000)).toBe(24);
  });

  it("is a flat line with nobody on it for a new seller", () => {
    const empty = drawPeople(0);
    expect(empty.line).toBe("M2 12L326 12");
    expect(empty.fills.join("")).toBe("");
  });

  it("never lifts the pen", () => {
    for (const n of [1, 8, 23]) expect(drawPeople(n).line.match(/M/g)).toHaveLength(1);
  });

  it("keeps everyone in place when the next buyer joins", () => {
    const before = drawPeople(10);
    const after = drawPeople(11, { fresh: true });
    expect(after.eyes).toBe(before.eyes);
    expect(after.added).not.toBeNull();
    expect(before.line.startsWith(after.line)).toBe(true);
  });

  it("gives every problem its own sign, however many there are", () => {
    for (const [drawn, problems] of [
      [1, 1],
      [2, 2],
      [5, 3],
      [23, 1],
      [24, 24],
      [6, 40],
    ]) {
      const holders = signHolders(drawn, problems);
      expect(holders.size).toBe(Math.min(drawn, problems));
      expect([...holders].every((i) => i >= 0 && i < drawn)).toBe(true);
      expect(drawPeople(drawn, { problems }).signs?.boxes.split("M")).toHaveLength(
        holders.size + 1,
      );
    }
    expect(drawPeople(23).signs).toBeNull();
  });

  it("never writes a broken number into a path", () => {
    for (let n = 0; n <= 45; n++) {
      expect(peopleSvg(drawPeople(n, { problems: n % 4 }))).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
});

describe("drawFace", () => {
  it("is always the same for the same name, in any case", () => {
    expect(drawFace("Amina")).toEqual(drawFace("amina"));
    const looks = new Set(["amina", "linh", "tunde", "budi", "sari"].map((n) => drawFace(n).line));
    expect(looks.size).toBeGreaterThan(1);
  });
});
