import { describe, expect, it } from "vitest";
import { fromStroops, isPositiveAmount, normalizeAmount, toStroops } from "./money";

describe("Pi amounts", () => {
  it("converts exactly, where floats would drift", () => {
    expect(toStroops("0.1") + toStroops("0.2")).toBe(toStroops("0.3"));
    expect(toStroops("10.5000000")).toBe(105_000_000n);
    expect(fromStroops(1n)).toBe("0.0000001");
  });

  it("normalises Horizon's padded amounts", () => {
    expect(normalizeAmount("10.5000000")).toBe("10.5");
    expect(normalizeAmount("7.0000000")).toBe("7");
  });

  it.each(["", "-1", "1e5", "1.12345678", "1,5", "abc", " ", "1.", "9999999999999"])(
    "rejects %j",
    (value) => {
      expect(() => toStroops(value)).toThrow(RangeError);
      expect(isPositiveAmount(value)).toBe(false);
    },
  );

  it("treats zero as not payable", () => {
    expect(isPositiveAmount("0.0000000")).toBe(false);
  });
});
