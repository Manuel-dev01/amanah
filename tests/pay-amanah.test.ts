import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PiPaymentCallbacks } from "@/lib/pi/sdk";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  createPayment: vi.fn(),
}));
vi.mock("@/lib/client/api", async (original) => ({
  ...(await original<typeof import("@/lib/client/api")>()),
  api: mocks.api,
}));
vi.mock("@/lib/client/pi-sign-in", () => ({ authenticateWithPi: async () => ({}) }));
vi.mock("@/lib/client/persona", () => ({ getPersona: () => null }));
vi.mock("@/lib/client/session", () => ({ getSession: () => ({ token: "t" }) }));
vi.mock("@/lib/pi/sdk", () => ({
  insidePiHost: () => true,
  piReady: async () => ({ createPayment: mocks.createPayment }),
}));

const { payAmanah } = await import("@/lib/client/pay-amanah");
const { ApiFailure } = await import("@/lib/client/api");
const { forgetUnfinished } = await import("@/lib/client/unfinished-payment");

const paid = { kind: "connect_wallet", address: "GWALLET" };
const connectWallet = (memo: string) => payAmanah("connect_wallet", memo);

/** Plays Pi's payment screen once it opens. */
const onScreen = (play: (pi: PiPaymentCallbacks) => void) =>
  mocks.createPayment.mockImplementationOnce((_: unknown, pi: PiPaymentCallbacks) => play(pi));
const sent = () => mocks.api.mock.calls.map(([, init]) => init.json);

beforeEach(() => {
  mocks.api.mockReset().mockResolvedValue({ result: paid });
  mocks.createPayment.mockReset();
  forgetUnfinished("p1");
});

describe("payAmanah", () => {
  it("asks for 0.01 Pi and passes both steps to our server", async () => {
    onScreen((pi) => {
      pi.onReadyForServerApproval("p1");
      pi.onReadyForServerCompletion("p1", "tx1");
    });
    expect(await connectWallet("memo")).toEqual(paid);
    expect(mocks.createPayment.mock.calls[0][0]).toEqual({
      amount: 0.01,
      memo: "memo",
      metadata: { kind: "connect_wallet" },
    });
    expect(sent()).toEqual([
      { step: "approve", paymentId: "p1" },
      { step: "complete", paymentId: "p1", txid: "tx1" },
    ]);
  });

  it("finishes a paid one on the next try instead of charging again", async () => {
    onScreen((pi) => pi.onReadyForServerCompletion("p1", "tx1"));
    mocks.api.mockRejectedValueOnce(new ApiFailure(0, "network"));
    await expect(connectWallet("memo")).rejects.toThrow("network");
    // Still failing: no second payment screen, and never a cancel.
    mocks.api.mockRejectedValueOnce(new ApiFailure(502, "pi_unavailable"));
    await expect(connectWallet("memo")).rejects.toThrow("pi_unavailable");
    expect(await connectWallet("memo")).toEqual(paid);
    expect(mocks.createPayment).toHaveBeenCalledTimes(1);
    expect(sent().map((json) => json.step)).toEqual(["complete", "complete", "complete"]);
  });

  it("clears an older payment that Pi says is in the way", async () => {
    onScreen((pi) => pi.onError(new Error("pending"), { identifier: "p1" }));
    mocks.api.mockResolvedValueOnce({ result: null });
    await expect(connectWallet("memo")).rejects.toThrow("payment_cleared");
    expect(sent()).toEqual([{ step: "resume", paymentId: "p1" }]);
  });

  it("finishes a payment for something else, then goes on with this one", async () => {
    onScreen((pi) => pi.onReadyForServerCompletion("p1", "tx1"));
    mocks.api.mockRejectedValueOnce(new ApiFailure(0, "network"));
    await expect(connectWallet("memo")).rejects.toThrow("network");
    const pro = { kind: "pro_month", proUntil: "2027-01-23T00:00:00.000Z" };
    mocks.api.mockResolvedValueOnce({ result: paid }).mockResolvedValueOnce({ result: pro });
    onScreen((pi) => pi.onReadyForServerCompletion("p2", "tx2"));
    expect(await payAmanah("pro_month", "memo")).toEqual(pro);
    expect(mocks.createPayment.mock.calls[1][0]).toMatchObject({
      amount: 1,
      metadata: { kind: "pro_month" },
    });
    expect(sent().map((json) => json.paymentId)).toEqual(["p1", "p1", "p2"]);
  });

  it("says so when the person cancels, or our server refuses", async () => {
    onScreen((pi) => pi.onCancel("p1"));
    await expect(connectWallet("memo")).rejects.toThrow("payment_cancelled");
    onScreen((pi) => pi.onReadyForServerApproval("p1"));
    mocks.api.mockRejectedValueOnce(new ApiFailure(409, "wallet_taken"));
    await expect(connectWallet("memo")).rejects.toThrow("wallet_taken");
  });
});
