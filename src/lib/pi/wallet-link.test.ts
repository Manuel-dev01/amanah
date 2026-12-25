import { expect, it } from "vitest";
import { walletLink } from "./wallet-link";

it("fills in the address, the exact amount and the network", () => {
  expect(walletLink({ address: "GABC", amount: "1.0092" }, "testnet")).toBe(
    "https://wallet.pinet.com/pay-request?publicKey=GABC&amount=1.0092&host_network=testnet",
  );
  expect(walletLink({ address: "GABC", amount: "5" }, "mainnet")).toContain("host_network=mainnet");
});
