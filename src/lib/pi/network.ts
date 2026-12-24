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
  /** Where smart contracts are called. Null while Pi has them only on Testnet. */
  rpcUrl: string | null;
  /** Amanah's own wallet, which is public. Null until this network has one. */
  appWallet: string | null;
}

export const NETWORKS: Record<PiNetwork, NetworkConfig> = {
  testnet: {
    id: "testnet",
    horizonUrl: "https://api.testnet.minepi.com",
    passphrase: "Pi Testnet",
    rpcUrl: "https://rpc.testnet.minepi.com",
    appWallet: "GDMZ3TBQ556EJVD2SRLQKCX6K26T46QMP43CNNVBWHIH7X2F24AXYI2G",
  },
  // Confirmed 2026-12-23 from the Horizon root document at this URL
  // (network_passphrase "Pi Network"). See SPIKES.md, S6.
  mainnet: {
    id: "mainnet",
    horizonUrl: "https://api.mainnet.minepi.com",
    passphrase: "Pi Network",
    rpcUrl: null,
    appWallet: null,
  },
};

export function parseNetwork(value: string | undefined): PiNetwork {
  if (value === undefined || value === "" || value === "testnet") return "testnet";
  if (value === "mainnet") return "mainnet";
  throw new Error(`NEXT_PUBLIC_PI_NETWORK must be "testnet" or "mainnet", got "${value}"`);
}

export const PI_NETWORK: PiNetwork = parseNetwork(process.env.NEXT_PUBLIC_PI_NETWORK);
export const network: NetworkConfig = NETWORKS[PI_NETWORK];
