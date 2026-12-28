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
  /** Pi said that this sign-in is for our app, and not only that it's valid. */
  ourApp?: boolean;
}

const meSchema = z.object({
  uid: z.string().min(1),
  app_id: z.string().optional().catch(undefined),
  username: z.string().min(1).optional(),
  preferred_language: z.string().optional().catch(undefined),
  wallet_address: z.string().optional().catch(undefined),
  credentials: z
    .object({ scopes: z.array(z.string()) })
    .optional()
    .catch(undefined),
});

// Undocumented. The shape is taken from the SDK's own use of these endpoints.
const walletsSchema = z.object({ wallets: z.array(z.object({ public_key: z.string() })) });
const refusalSchema = z.object({ error: z.string().regex(/^[a-z_]{1,60}$/) });
const PUBLIC_KEY = /^G[A-Z2-7]{55}$/;

async function walletList(path: string, accessToken: string): Promise<string[] | null> {
  try {
    const { status, body } = await piGetAsUser(path, accessToken);
    const parsed = walletsSchema.safeParse(body);
    if (status !== 200 || !parsed.success) {
      const reason = refusalSchema.safeParse(body).data?.error ?? "no reason given";
      console.warn(`[pi] ${path} answered ${status} without a wallet list: ${reason}`);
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
  const { uid, app_id, username, preferred_language, wallet_address, credentials } = parsed.data;
  // A token from another app would name the same person under another uid.
  const ours = process.env.PI_APP_ID;
  if (ours && app_id !== ours) {
    console.warn(`[pi] token issued to app ${app_id ?? "unknown"}`);
    // Pi may leave the field out. Naming another app is a borrowed token.
    if (app_id) throw new ApiError("unauthorized", "pi_token_invalid");
  }
  if (!username) throw new ApiError("invalid_request", "username_required");

  const [wallets, migratedWallets] = await Promise.all([
    walletList("/user_wallets", accessToken),
    walletList("/user_migrated_wallets", accessToken),
  ]);
  if (!wallets) {
    // Names only, never values: enough to tell a missing permission from a missing wallet.
    const fields = Object.keys(me.body as object).join(",");
    console.warn(`[pi] /me has ${fields}; allowed: ${credentials?.scopes.join(",") ?? "unknown"}`);
  }
  // Pi documents this field for the SDK. When /me carries it too, it comes from Pi, not the phone.
  const fromMe = wallet_address && PUBLIC_KEY.test(wallet_address) ? [wallet_address] : null;
  return {
    uid,
    username,
    preferredLanguage: preferred_language ?? null,
    wallets: wallets ?? fromMe,
    migratedWallets,
    ourApp: Boolean(ours) && app_id === ours,
  };
}
