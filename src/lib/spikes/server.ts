import "server-only";
import { ApiError } from "@/lib/api/errors";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { PI_NETWORK } from "@/lib/pi/network";

export const spikesEnabled = () => process.env.SPIKES_ENABLED === "1";

/** Fixed here, not sent by the phone, so a test can never move a large amount. */
export const SPIKE_AMOUNT = PI_NETWORK === "mainnet" ? "0.01" : "0.1";

/** The harness doesn't exist unless it is switched on. */
export async function guardSpikes(request: Request) {
  if (!spikesEnabled()) throw new ApiError("not_found");
  await enforceLimit(`spikes:${clientIp(request)}`, 240, 60);
}
