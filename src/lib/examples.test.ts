import { describe, expect, it } from "vitest";
import { circleSeller, honestSeller, problemSeller, recordOf } from "./examples";

describe("the example sellers", () => {
  it("counts the honest seller's buyers once each", () => {
    expect(recordOf(honestSeller())).toMatchObject({
      independentCounterparties: 23,
      settledTrades: 31,
      cities: 7,
      problems: 0,
      flags: [],
    });
  });

  it("never counts the circle, however often the Pi goes round", () => {
    for (const rounds of [1, 2, 5, 12]) {
      const result = recordOf(circleSeller(rounds, 0));
      expect(result.settledTrades).toBe(rounds * 2);
      expect(result.independentCounterparties).toBe(0);
      expect(result.flags.map(({ code }) => code)).toEqual(
        expect.arrayContaining(["reciprocal", "circle"]),
      );
    }
  });

  it("still counts strangers who buy from someone in a circle", () => {
    expect(recordOf(circleSeller(4, 1)).independentCounterparties).toBe(1);
    expect(recordOf(circleSeller(4, 3)).independentCounterparties).toBe(3);
  });

  it("shows a problem until it is settled", () => {
    expect(recordOf(problemSeller(false))).toMatchObject({
      independentCounterparties: 6,
      problems: 1,
    });
    expect(recordOf(problemSeller(true))).toMatchObject({
      independentCounterparties: 6,
      problems: 0,
    });
  });
});
