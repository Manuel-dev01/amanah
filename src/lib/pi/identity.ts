import "server-only";
import { z } from "zod";
import { ApiError } from "@/lib/api/errors";
import { piGetAsUser } from "./platform";

/** What Pi's own servers say about a person. Nothing here comes from the phone. */
export interface PiIdentity {
  uid: string;
  username: string;
  preferredLanguage: string | null;
  /** Wallet addresses, or null when Pi couldn't tell us this time. */
  wallets: string[] | null;
  /** Wallets that passed KYC and moved to Mainnet. Null as above. */
  migratedWallets: string[] | null;
}

const meSchema = z.object({
  uid: z.string().min(1),
  username: z.string().min(1).optional(),
  preferred_language: z.string().optional().catch(undefined),
});

// Undocumented. The shape is taken from the SDK's own use of these endpoints.
const walletsSchema = z.object({ wallets: z.array(z.object({ public_key: z.string() })) });
const PUBLIC_KEY = /^G[A-Z2-7]{55}$/;

async function walletList(path: string, accessToken: string): Promise<string[] | null> {
  try {
    const { status, body } = await piGetAsUser(path, accessToken);
    const parsed = walletsSchema.safeParse(body);
    if (status !== 200 || !parsed.success) {
      console.warn(`[pi] ${path} answered ${status} without a wallet list`);
      return null;
    }
    return parsed.data.wallets.map((w) => w.public_key).filter((key) => PUBLIC_KEY.test(key));
  } catch (error) {
    console.warn(`[pi] ${path} failed`, error instanceof Error ? error.name : "unknown");
    return null;
  }
}

/** Checks an access token with Pi. Throws unless Pi confirms who it belongs to. */
export async function identifyPioneer(accessToken: string): Promise<PiIdentity> {
  let me;
  try {
    me = await piGetAsUser("/me", accessToken);
  } catch {
    throw new ApiError("upstream_unavailable", "pi_unavailable");
  }
  if (me.status === 401 || me.status === 403)
    throw new ApiError("unauthorized", "pi_token_invalid");
  const parsed = meSchema.safeParse(me.body);
  if (me.status !== 200 || !parsed.success) {
    throw new ApiError("upstream_unavailable", "pi_unavailable");
  }
  const { uid, username, preferred_language } = parsed.data;
  if (!username) throw new ApiError("invalid_request", "username_required");

  const [wallets, migratedWallets] = await Promise.all([
    walletList("/user_wallets", accessToken),
    walletList("/user_migrated_wallets", accessToken),
  ]);
  return {
    uid,
    username,
    preferredLanguage: preferred_language ?? null,
    wallets,
    migratedWallets,
  };
}
