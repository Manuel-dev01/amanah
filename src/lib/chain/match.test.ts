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

  it("adds up payments from one wallet, in the order they arrived", () => {
    const first = pay({ amount: "7.5" });
    const rest = pay({ amount: "2.5", createdAt: new Date("2026-12-24T10:05:00Z") });
    expect(matchPayment(intent, [rest, first])).toEqual({
      kind: "settled",
      payment: { ...rest, amount: "10" },
    });
  });

  it("doesn't add up payments from different wallets", () => {
    const payments = [pay({ amount: "6" }), pay({ amount: "7", from: "GFRIEND" })];
    expect(matchPayment(intent, payments)).toEqual({ kind: "underpaid", received: "7" });
  });

  describe("without a memo", () => {
    const silent = (over: Partial<MatchablePayment> = {}) => pay({ memo: null, ...over });
    const uneven = { ...intent, payAmount: "10.0042" };
    const linked = { ...intent, payer: "GBUYER", payerLinked: true, payerAlone: true };

    it("never takes a stranger's payment that was there before the request", () => {
      const earlier = (ms: number) =>
        silent({ amount: "10.0042", createdAt: new Date(createdAt.getTime() - ms) });
      expect(matchPayment(uneven, [earlier(3_000)]).kind).toBe("none");
      expect(matchPayment(uneven, [earlier(1_000)]).kind).toBe("settled");
    });

    it("finds a rounded-up payment from a linked wallet, but only when it's clear", () => {
      const five = { ...linked, amount: "4.8" };
      expect(matchPayment(five, [silent({ amount: "5" })]).kind).toBe("settled");
      expect(matchPayment(five, [silent({ amount: "6" })]).kind).toBe("none");
      expect(matchPayment(five, [silent({ amount: "4.5" })]).kind).toBe("none");
      expect(matchPayment({ ...five, payerAlone: false }, [silent({ amount: "5" })]).kind).toBe(
        "none",
      );
    });

    it("leaves a wallet that was only typed in to the seller", () => {
      const typed = { ...linked, payerLinked: false };
      const payment = silent({ txHash: "h1" });
      expect(matchPayment(typed, [payment])).toEqual({ kind: "offered", payment });
      expect(matchPayment(typed, [silent({ amount: "10.5" })]).kind).toBe("none");
      expect(matchPayment({ ...typed, offerRefused: "h1" }, [payment]).kind).toBe("none");
    });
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
