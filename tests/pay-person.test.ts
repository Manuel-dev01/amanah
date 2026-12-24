import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ api: vi.fn(), signTransaction: vi.fn() }));
vi.mock("@/lib/client/api", async (original) => ({
  ...(await original<typeof import("@/lib/client/api")>()),
  api: mocks.api,
}));
vi.mock("@/lib/client/pi-sign-in", () => ({ authenticateWithPi: async () => ({}) }));
vi.mock("@/lib/client/persona", () => ({ getPersona: () => null }));
vi.mock("@/lib/pi/sdk", () => ({
  insidePiHost: () => true,
  piReady: async () => ({ Wallet: { signTransaction: mocks.signTransaction } }),
}));

const { payPerson } = await import("@/lib/client/pay-person");
const { ApiFailure } = await import("@/lib/client/api");

/** How our server answers each step. An error is thrown. */
function server({ xdr = "unsigned" as unknown, signed = "sent" as unknown } = {}) {
  const answer = (value: unknown) => {
    if (value instanceof Error) throw value;
    return value;
  };
  mocks.api.mockImplementation(async (path: string) => {
    if (path.endsWith("/xdr")) return { xdr: answer(xdr) };
    if (path.endsWith("/signed")) return { result: answer(signed) };
    return { ok: true };
  });
}
const calls = (step: string) =>
  mocks.api.mock.calls
    .filter(([path]) => path === `/api/intents/i1/${step}`)
    .map(([, i]) => i.json);

beforeEach(() => {
  mocks.api.mockReset();
  mocks.signTransaction.mockReset().mockResolvedValue({ signedXdr: "signed" });
  server();
});

describe("payPerson", () => {
  it("has the buyer sign what our server prepared, then sends that", async () => {
    expect(await payPerson("i1")).toBe("sent");
    expect(mocks.signTransaction).toHaveBeenCalledWith("unsigned");
    expect(calls("signed")).toEqual([{ xdr: "signed" }]);
    // What we learn from it holds field names, never the signed payment.
    expect(calls("wallet-note").at(-1)).toEqual({
      step: "sign",
      ok: true,
      message: "signedXdr: string",
    });
  });

  it("sends nothing when the buyer cancels or Pi Wallet can't", async () => {
    mocks.signTransaction.mockRejectedValueOnce(new Error("User cancelled"));
    await expect(payPerson("i1")).rejects.toThrow("payment_cancelled");
    mocks.signTransaction.mockRejectedValueOnce(new Error("Method not supported"));
    await expect(payPerson("i1")).rejects.toThrow("wallet_failed");
    server({ xdr: new ApiFailure(409, "buyer_wallet_missing") });
    await expect(payPerson("i1")).rejects.toThrow("buyer_wallet_missing");
    expect(calls("signed")).toEqual([]);
  });

  it("never says nothing was paid when the payment may still arrive", async () => {
    mocks.signTransaction.mockResolvedValueOnce({ txid: "abc" });
    expect(await payPerson("i1")).toBe("unknown");
    server({ signed: new ApiFailure(0, "network") });
    expect(await payPerson("i1")).toBe("unknown");
    server({ signed: "unknown" });
    expect(await payPerson("i1")).toBe("unknown");
    server({ signed: "not_enough_pi" });
    await expect(payPerson("i1")).rejects.toThrow("not_enough_pi");
    server({ signed: new ApiFailure(400, "payment_not_accepted") });
    await expect(payPerson("i1")).rejects.toThrow("payment_not_accepted");
  });
});
