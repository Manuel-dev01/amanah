import { Asset } from "@stellar/stellar-sdk";
import { network as currentNetwork, type NetworkConfig } from "@/lib/pi/network";

/**
 * x402: an AI agent asks for something, is told the price, and asks again with
 * a signed payment. No account and no API key. This is version 2 of the
 * protocol with its "exact" scheme for Stellar, which the Pi blockchain is built
 * on. One difference, which `extra` announces: the agent pays the network fee
 * itself, so our server signs nothing.
 */
export const X402_VERSION = 2;
/** 0.01 Pi, in stroops. */
export const REPORT_PRICE = 100_000n;
export const MAX_SECONDS = 120;

export interface PaymentRequirements {
  scheme: "exact";
  network: string;
  asset: string;
  amount: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: Record<string, unknown>;
}

export interface PaymentRequired {
  x402Version: typeof X402_VERSION;
  error: string;
  resource: { url: string; description: string; mimeType: string };
  accepts: PaymentRequirements[];
}

export interface PaymentReceipt {
  success: true;
  transaction: string;
  network: string;
  payer: string;
  amount: string;
}

/** The token contract that stands for Pi itself. */
export const piToken = (net: NetworkConfig = currentNetwork) =>
  Asset.native().contractId(net.passphrase);

/** What we charge, or null where agents can't pay yet. */
export function requirements(net: NetworkConfig = currentNetwork): PaymentRequirements | null {
  if (!net.rpcUrl || !net.appWallet) return null;
  return {
    scheme: "exact",
    network: `stellar:pi-${net.id}`,
    asset: piToken(net),
    amount: String(REPORT_PRICE),
    payTo: net.appWallet,
    maxTimeoutSeconds: MAX_SECONDS,
    extra: {
      name: net.id === "testnet" ? "Test Pi" : "Pi",
      decimals: 7,
      areFeesSponsored: false,
      networkPassphrase: net.passphrase,
      rpcUrl: net.rpcUrl,
    },
  };
}

export const toHeader = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64");
export function fromHeader(value: string): unknown {
  try {
    return JSON.parse(Buffer.from(value, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

/** What an agent is told when it hasn't paid, or when its payment was refused. */
export function paymentRequired(url: string, error: string): PaymentRequired | null {
  const accepts = requirements();
  return (
    accepts && {
      x402Version: X402_VERSION,
      error,
      resource: {
        url,
        description:
          "A Pi seller's full trading record: signals, the last 12 months, and a proof " +
          "saved on the Pi blockchain",
        mimeType: "application/json",
      },
      accepts: [accepts],
    }
  );
}
