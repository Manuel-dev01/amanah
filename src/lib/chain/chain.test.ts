import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { NETWORKS, parseNetwork } from "@/lib/pi/network";
import { parsePayment } from "./horizon";
import { buildPaymentXdr, isWalletAddress } from "./payment-xdr";

const buyer = Keypair.random().publicKey();
const seller = Keypair.random().publicKey();

describe("buildPaymentXdr", () => {
  it("builds one unsigned native payment with the memo", () => {
    const xdr = buildPaymentXdr(
      {
        source: buyer,
        destination: seller,
        amount: "12.5000000",
        memo: "AMN-7Q3K9F",
        sequence: "41",
        fee: "100000",
      },
      NETWORKS.testnet,
    );
    const tx = TransactionBuilder.fromXDR(xdr, "Pi Testnet");
    if (!("operations" in tx) || !("source" in tx)) throw new Error("unexpected fee bump");
    expect(tx.source).toBe(buyer);
    expect(tx.sequence).toBe("42");
    expect(tx.signatures).toHaveLength(0);
    expect(Buffer.from(tx.memo.value as Uint8Array).toString()).toBe("AMN-7Q3K9F");
    expect(tx.operations).toHaveLength(1);
    expect(tx.operations[0]).toMatchObject({
      type: "payment",
      destination: seller,
      amount: "12.5000000",
    });
  });
});

describe("isWalletAddress", () => {
  it("accepts public keys and rejects secrets", () => {
    expect(isWalletAddress(buyer)).toBe(true);
    expect(isWalletAddress(Keypair.random().secret())).toBe(false);
    expect(isWalletAddress("G123")).toBe(false);
  });
});

describe("parseNetwork", () => {
  it("defaults to testnet and refuses typos", () => {
    expect(parseNetwork(undefined)).toBe("testnet");
    expect(parseNetwork("mainnet")).toBe("mainnet");
    expect(() => parseNetwork("main")).toThrow();
  });
});

describe("parsePayment", () => {
  const record = {
    id: "1",
    type: "payment",
    transaction_successful: true,
    transaction_hash: "abc",
    created_at: "2026-12-23T07:16:50Z",
    asset_type: "native",
    from: buyer,
    to: seller,
    amount: "3.0000000",
    transaction: { memo_type: "text", memo: "AMN-7Q3K9F", ledger: 5, successful: true },
  };

  it("reads a native payment with its joined memo", () => {
    expect(parsePayment(record, seller)).toMatchObject({
      from: buyer,
      amount: "3.0000000",
      memo: "AMN-7Q3K9F",
      ledger: 5,
    });
  });

  it("ignores failed, outgoing and non-native payments", () => {
    expect(parsePayment({ ...record, transaction_successful: false }, seller)).toBeNull();
    expect(parsePayment(record, buyer)).toBeNull();
    // Anyone can issue a token called "Pi". Only the native asset counts.
    expect(
      parsePayment({ ...record, asset_type: "credit_alphanum4", asset_code: "PI" }, seller),
    ).toBeNull();
  });
});
