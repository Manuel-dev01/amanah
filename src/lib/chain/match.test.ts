import { describe, expect, it } from "vitest";
import {
  isIntentId,
  memoFor,
  newIntentId,
  newShortCode,
  shortCodeFromMemo,
} from "@/lib/intents/codes";
import { matchPayment, type MatchablePayment } from "./match";

const createdAt = new Date("2026-12-24T10:00:00Z");
const intent = { shortCode: "7Q3K9F", sellerWallet: "GSELLER", amount: "10", createdAt };
const pay = (over: Partial<MatchablePayment> = {}): MatchablePayment => ({
  from: "GBUYER",
  to: "GSELLER",
  amount: "10.0000000",
  memo: "AMN-7Q3K9F",
  createdAt: new Date("2026-12-24T10:01:00Z"),
  ...over,
});

describe("memo codes", () => {
  it("round-trips generated codes", () => {
    for (let i = 0; i < 200; i++) {
      const code = newShortCode();
      expect(shortCodeFromMemo(memoFor(code))).toBe(code);
      expect(isIntentId(newIntentId())).toBe(true);
    }
  });

  it("fits in a 28-byte text memo", () => {
    expect(memoFor(newShortCode()).length).toBeLessThanOrEqual(28);
  });

  it.each(["amn-7q3k9f", " AMN 7Q3K9F ", "AMN7Q3K9F", "AMN–7Q3K9F"])(
    "accepts retyped %j",
    (memo) => {
      expect(shortCodeFromMemo(memo)).toBe("7Q3K9F");
    },
  );

  it.each([null, "", "hello", "AMN-", "AMN-7Q3K", "AMN-7Q3K9F2", "XAMN-7Q3K9F"])(
    "ignores %j",
    (memo) => expect(shortCodeFromMemo(memo)).toBeNull(),
  );
});

describe("matchPayment", () => {
  it("settles an exact payment", () => {
    expect(matchPayment(intent, [pay()]).kind).toBe("settled");
  });

  it("settles an overpayment", () => {
    expect(matchPayment(intent, [pay({ amount: "10.5" })]).kind).toBe("settled");
  });

  it("reports an underpayment without settling", () => {
    expect(matchPayment(intent, [pay({ amount: "9.9999999" })])).toMatchObject({
      kind: "underpaid",
      received: "9.9999999",
    });
  });

  it("settles when a full payment follows a short one", () => {
    const short = pay({ amount: "1" });
    const full = pay({ createdAt: new Date("2026-12-24T10:05:00Z") });
    expect(matchPayment(intent, [full, short])).toMatchObject({ kind: "settled", payment: full });
  });

  it.each([
    ["another destination", { to: "GOTHER" }],
    ["another memo", { memo: "AMN-222222" }],
    ["no memo", { memo: null }],
    ["a payment older than the request", { createdAt: new Date("2026-12-24T09:00:00Z") }],
  ])("ignores %s", (_name, over) => {
    expect(matchPayment(intent, [pay(over)]).kind).toBe("none");
  });
});
