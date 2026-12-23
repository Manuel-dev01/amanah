import { describe, expect, it } from "vitest";
import { problemState } from "./problem";

const report = (over: object = {}) => ({
  openedBy: "buyer",
  status: "open" as const,
  resolution: null,
  ...over,
});
const state = (over: object = {}) =>
  problemState({ buyerId: "buyer", buyerRating: null, dispute: null, ...over });

describe("problemState", () => {
  it("follows a buyer's report from the first minute to the end", () => {
    expect(state()).toBeNull();
    expect(state({ dispute: report() })).toBe("waiting");
    expect(state({ dispute: report({ status: "reviewing" }) })).toBe("review");
    const resolved = (resolution: string) =>
      state({ buyerRating: "problem", dispute: report({ status: "resolved", resolution }) });
    expect(resolved("for_opener")).toBe("agreed");
    expect(resolved("against_opener")).toBeNull();
    expect(resolved("mutual")).toBeNull();
  });

  it("goes back to the buyer's own rating when a report is withdrawn", () => {
    const dispute = report({ status: "resolved", resolution: "withdrawn" });
    expect(state({ dispute, buyerRating: "good" })).toBeNull();
    expect(state({ dispute, buyerRating: "problem" })).toBe("reported");
  });

  it("never marks a seller for their own report about a buyer, unless they lose it", () => {
    expect(state({ dispute: report({ openedBy: "seller" }) })).toBeNull();
    const lost = report({
      openedBy: "seller",
      status: "resolved",
      resolution: "against_opener",
    });
    expect(state({ dispute: lost })).toBe("agreed");
  });
});
