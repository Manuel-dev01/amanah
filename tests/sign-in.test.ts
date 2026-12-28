import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  bearerSession,
  chooseWallet,
  endSession,
  SESSION_TTL_MS,
  sessionUser,
  startSession,
} from "@/lib/auth/session";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import { identifyPioneer, type PiIdentity } from "@/lib/pi/identity";
import { deleteUser } from "@/lib/users/service";

const NOW = new Date("2026-12-24T10:00:00Z");
const A = `G${"A".repeat(55)}`;
const B = `G${"B".repeat(55)}`;
const pioneer = (over: Partial<PiIdentity> = {}): PiIdentity => ({
  uid: "uid-1",
  username: "Ada",
  preferredLanguage: null,
  wallets: [A],
  migratedWallets: [A],
  ...over,
});

let db: Db;
beforeAll(async () => {
  db = await createPgliteDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate table users cascade`);
});

describe("sessions", () => {
  it("signs a new person in, and stores only a hash of the token", async () => {
    const { token, user } = await startSession(db, pioneer(), "vi", NOW);
    expect(user).toMatchObject({
      username: "Ada",
      walletAddress: A,
      verifiedAt: NOW,
      locale: "vi",
    });
    expect((await sessionUser(db, token, NOW))?.id).toBe(user.id);
    expect(JSON.stringify(await db.select().from(schema.sessions))).not.toContain(token);
  });

  it("keeps the same account, and follows a changed username", async () => {
    const first = await startSession(db, pioneer(), "en", NOW);
    const again = await startSession(db, pioneer({ username: "Ada2" }), "en", NOW);
    expect(again.user).toMatchObject({ id: first.user.id, username: "Ada2" });
    expect(await sessionUser(db, first.token, NOW)).not.toBeNull();
  });

  it("never opens an account for the same username under another uid", async () => {
    await startSession(db, pioneer(), "en", NOW);
    await expect(
      startSession(db, pioneer({ uid: "uid-2", username: "ADA" }), "en"),
    ).rejects.toThrow("account_conflict");
    expect(await db.select().from(schema.users)).toHaveLength(1);
  });

  it("gives a wallet and its badge to one person only", async () => {
    await startSession(db, pioneer(), "en", NOW);
    const { user } = await startSession(db, pioneer({ uid: "uid-2", username: "eve" }), "en", NOW);
    expect(user).toMatchObject({ walletAddress: null, verifiedAt: null });
  });

  it("keeps the badge and wallet when Pi doesn't answer, and drops the badge when it says no", async () => {
    await startSession(db, pioneer(), "en", NOW);
    const quiet = pioneer({ wallets: null, migratedWallets: null });
    expect((await startSession(db, quiet, "en", NOW)).user).toMatchObject({
      walletAddress: A,
      verifiedAt: NOW,
    });
    const { user } = await startSession(db, pioneer({ migratedWallets: [] }), "en", NOW);
    expect(user).toMatchObject({ walletAddress: A, verifiedAt: null });
  });

  it("ends when it expires, on sign-out and when the account is deleted", async () => {
    const one = await startSession(db, pioneer(), "en", NOW);
    expect(await sessionUser(db, one.token, new Date(NOW.getTime() + SESSION_TTL_MS))).toBeNull();
    await endSession(db, one.token);
    expect(await sessionUser(db, one.token, NOW)).toBeNull();
    const two = await startSession(db, pioneer(), "en", NOW);
    await deleteUser(db, two.user, NOW);
    expect(await sessionUser(db, two.token, NOW)).toBeNull();
    expect(await db.select().from(schema.sessions)).toHaveLength(0);
    // Coming back starts a new, empty account.
    expect((await startSession(db, pioneer(), "en", NOW)).user.id).not.toBe(two.user.id);
  });

  it("uses Pi's language when Amanah has it, otherwise the one on screen", async () => {
    const locale = async (preferredLanguage: string) =>
      (await startSession(db, pioneer({ preferredLanguage }), "vi", NOW)).user.locale;
    expect(await locale("id-ID")).toBe("id");
    expect(await locale("fr")).toBe("vi");
  });

  it("resets the wallet's age when the wallet changes", async () => {
    const { user } = await startSession(db, pioneer(), "en", NOW);
    await db
      .update(schema.users)
      .set({ walletFirstSeenAt: NOW })
      .where(eq(schema.users.id, user.id));
    expect((await startSession(db, pioneer(), "en", NOW)).user.walletFirstSeenAt).toEqual(NOW);
    const moved = pioneer({ wallets: [B], migratedWallets: [B] });
    expect((await startSession(db, moved, "en", NOW)).user).toMatchObject({
      walletAddress: B,
      walletFirstSeenAt: null,
    });
  });
});

it("chooses the migrated wallet on Mainnet and never switches because of order", () => {
  const lists = { wallets: [A], migratedWallets: [B] };
  expect(chooseWallet(null, lists, "mainnet")).toBe(B);
  expect(chooseWallet(null, lists, "testnet")).toBe(A);
  expect(chooseWallet(A, lists, "mainnet")).toBe(A);
  expect(chooseWallet("GOLD", { wallets: [A], migratedWallets: null })).toBe("GOLD");
});

it("reads only our own session tokens from the header", () => {
  const read = (value: string) =>
    bearerSession(new Request("http://x", { headers: { authorization: value } }));
  expect(read("Bearer ams_abc-1")).toBe("ams_abc-1");
  expect(read("Bearer amn_abc")).toBeNull();
  expect(read("ams_abc")).toBeNull();
});

describe("identifyPioneer", () => {
  const answers = (map: Record<string, [number, unknown]>) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const [status, body] = map[url.replace("https://api.minepi.com/v2", "")] ?? [500, null];
        return new Response(JSON.stringify(body), { status });
      }),
    );
  beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("combines what Pi says, and ignores malformed addresses", async () => {
    answers({
      "/me": [200, { uid: "u", username: "Ada", credentials: { scopes: [] } }],
      "/user_wallets": [200, { wallets: [{ public_key: A }, { public_key: "nope" }] }],
      "/user_migrated_wallets": [403, { error: "missing_wallet_address_scope" }],
    });
    expect(await identifyPioneer("t")).toEqual({
      uid: "u",
      ourApp: false,
      username: "Ada",
      preferredLanguage: null,
      wallets: [A],
      migratedWallets: null,
    });
  });

  it("refuses bad tokens, outages and missing usernames", async () => {
    answers({ "/me": [401, null] });
    await expect(identifyPioneer("t")).rejects.toThrow("pi_token_invalid");
    answers({ "/me": [500, null] });
    await expect(identifyPioneer("t")).rejects.toThrow("pi_unavailable");
    answers({ "/me": [200, { uid: "u" }] });
    await expect(identifyPioneer("t")).rejects.toThrow("username_required");
  });

  it("refuses a token that was made for another app", async () => {
    vi.stubEnv("PI_APP_ID", "ours");
    const me = (app_id?: string) =>
      answers({ "/me": [200, { uid: "u", username: "Ada", app_id }] });
    me("theirs");
    await expect(identifyPioneer("t")).rejects.toThrow("pi_token_invalid");
    me("ours");
    expect((await identifyPioneer("t")).uid).toBe("u");
    // Pi doesn't always say, and that alone is no reason to lock people out.
    me();
    expect((await identifyPioneer("t")).uid).toBe("u");
    vi.unstubAllEnvs();
  });
});
