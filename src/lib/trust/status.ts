import { PI_NETWORK, type PiNetwork } from "@/lib/pi/network";

/** Which words describe someone. Test Pi proves a wallet, not an identity. */
export function statusKey(verified: boolean, network: PiNetwork = PI_NETWORK) {
  if (!verified) return "unverified";
  return network === "mainnet" ? "verified" : "testAccount";
}
