import { Account, Asset, Keypair, Memo, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPaymentXdr } from "@/lib/chain/payment-xdr";
import { readSignedPayment, sendSignedPayment } from "@/lib/chain/signed-payment";
import { withoutSecrets } from "@/lib/intents/wallet-notes";
import { NETWORKS } from "@/lib/pi/network";

const net = NETWORKS.testnet;
const buyer = Keypair.random();
const seller = Keypair.random().publicKey();
const expected = {
  source: buyer.publicKey(),
  destination: seller,
  amount: "1.0000000",
  memo: "AMN-7Q3K",
};

function sign(xdr: string, signer = buyer) {
  const tx = TransactionBuilder.fromXDR(xdr, net.passphrase);
  tx.sign(signer);
  return tx.toXDR();
}
const built = (over: Partial<typeof expected> = {}) =>
  buildPaymentXdr({ ...expected, ...over, sequence: "1", fee: "100000" }, net);

afterEach(() => void vi.unstubAllGlobals());

describe("a payment signed in Pi Wallet", () => {
  const reason = (xdr: string) => {
    try {
      readSignedPayment(xdr, expected, net);
      return "accepted";
    } catch (error) {
      return (error as Error).message;
    }
  };

  it("is passed on only if it is the one we prepared", () => {
    expect(reason(sign(built()))).toBe("accepted");
    expect(readSignedPayment(sign(built()), expected, net).hash).toMatch(/^[0-9a-f]{64}$/);
    const other = Keypair.random().publicKey();
    for (const xdr of [
      "AAAA",
      built(), // Not signed.
      sign(built({ amount: "10" })),
      sign(built({ destination: other })),
      sign(built({ source: other })),
      sign(built({ memo: "AMN-XXXX" })),
    ]) {
      expect(reason(xdr)).toBe("payment_not_accepted");
    }
    const payment = Operation.payment({
      destination: seller,
      asset: Asset.native(),
      amount: "1",
    });
    const two = new TransactionBuilder(new Account(buyer.publicKey(), "1"), {
      fee: "100000",
      networkPassphrase: net.passphrase,
    })
      .addOperation(payment)
      .addOperation(payment)
      .addMemo(Memo.text(expected.memo))
      .setTimeout(180)
      .build()
      .toXDR();
    expect(reason(sign(two))).toBe("payment_not_accepted");
  });

  /** Pi's blockchain: how it answers the payment, and whether it has it already. */
  function chain(answer: { status: number; codes?: [string, string?] } | "down", has = false) {
    const fetched = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method !== "POST") {
        if (!has) return Response.json({}, { status: 404 });
        return Response.json({
          hash: url.split("/").pop(),
          successful: true,
          ledger: 5,
          created_at: "2026-12-24T10:00:00Z",
        });
      }
      if (answer === "down") throw new TypeError("fetch failed");
      const [transaction, operation] = answer.codes ?? [];
      return Response.json(
        { extras: { result_codes: { transaction, operations: operation && [operation] } } },
        { status: answer.status },
      );
    });
    vi.stubGlobal("fetch", fetched);
    return fetched;
  }
  const send = async () => (await sendSignedPayment("signed", "ab".repeat(32), net)).result;

  it("only says nothing was paid when that is certain", async () => {
    const posted = chain({ status: 200 });
    expect(await send()).toBe("sent");
    expect(String(posted.mock.calls[0][1]?.body)).toBe("tx=signed");

    chain({ status: 400, codes: ["tx_failed", "op_underfunded"] });
    expect(await send()).toBe("not_enough_pi");
    chain({ status: 400, codes: ["tx_insufficient_balance"] });
    expect(await send()).toBe("not_enough_pi");
    chain({ status: 400, codes: ["tx_too_late"] });
    expect(await send()).toBe("payment_too_late");
    chain({ status: 400, codes: ["tx_bad_auth"] });
    expect(await send()).toBe("wallet_failed");

    // It may still arrive, or Pi Wallet signed and sent it another way.
    for (const answer of [
      "down",
      { status: 504 },
      { status: 400 },
      { status: 400, codes: ["tx_bad_seq"] },
    ] as Parameters<typeof chain>[0][]) {
      chain(answer);
      expect(await send()).toBe("unknown");
    }
    chain({ status: 400, codes: ["tx_bad_seq"] }, true);
    expect(await send()).toBe("sent");
  });

  it("leaves no wallet or payment in a saved error text", () => {
    const text = withoutSecrets(`No ${seller} in ${built()} for Pi Wallet`);
    expect(text).toBe("No [wallet] in [data] for Pi Wallet");
  });
});
