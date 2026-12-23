/**
 * One deployment serves exactly one Pi network. Staging runs on Testnet and
 * Production on Mainnet, matching Pi's permanent per-app split, so reputation
 * earned with Test Pi can never leak into Mainnet scores.
 */
export type PiNetwork = "testnet" | "mainnet";

export interface NetworkConfig {
  id: PiNetwork;
  horizonUrl: string;
  passphrase: string;
}

export const NETWORKS: Record<PiNetwork, NetworkConfig> = {
  testnet: {
    id: "testnet",
    horizonUrl: "https://api.testnet.minepi.com",
    passphrase: "Pi Testnet",
  },
  // Confirmed 2026-12-23 from the Horizon root document at this URL
  // (network_passphrase "Pi Network"). See SPIKES.md, S6.
  mainnet: {
    id: "mainnet",
    horizonUrl: "https://api.mainnet.minepi.com",
    passphrase: "Pi Network",
  },
};

export function parseNetwork(value: string | undefined): PiNetwork {
  if (value === undefined || value === "" || value === "testnet") return "testnet";
  if (value === "mainnet") return "mainnet";
  throw new Error(`NEXT_PUBLIC_PI_NETWORK must be "testnet" or "mainnet", got "${value}"`);
}

export const PI_NETWORK: PiNetwork = parseNetwork(process.env.NEXT_PUBLIC_PI_NETWORK);
export const network: NetworkConfig = NETWORKS[PI_NETWORK];
