import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { startSession } from "@/lib/auth/session";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { piPayments, type PiPayment } from "@/lib/pi/payments";
import { statusKey } from "@/lib/trust/status";
import { deleteUser } from "@/lib/users/service";
import { approveConnection, completeConnection, resumeConnection } from "@/lib/wallet/connect";

const NOW = new Date("2026-12-24T10:00:00Z");
const A = `G${"A".repeat(55)}`;
const B = `G${"B".repeat(55)}`;

/** Behaves like Pi's payment server, for the payments it's given. */
function fakePi(...payments: PiPayment[]) {
  const held = new Map(payments.map((p) => [p.identifier, p]));
  const change = (id: string, status: Partial<PiPayment["status"]>, more = {}) => {
    const next = { ...held.get(id)!, ...more };
    next.status = { ...next.status, ...status };
    held.set(id, next);
    return next;
  };
  return {
    get: vi.fn(async (id: string) => held.get(id)!),
    approve: vi.fn(async (id: string) => change(id, { developer_approved: true })),
    complete: vi.fn(async (id: string, txid: string) =>
      change(
        id,
        { developer_completed: true, transaction_verified: true },
        { transaction: { txid, verified: true } },
      ),
    ),
    cancel: vi.fn(async (id: string) => change(id, { cancelled: true })),
  };
}

const status = {
  developer_approved: false,
  transaction_verified: false,
  developer_completed: false,
  cancelled: false,
  user_cancelled: false,
};
const payment = (over: Partial<PiPayment> = {}): PiPayment => ({
  identifier: "pay-1",
  user_uid: "uid-ada",
  amount: 0.01,
  metadata: { kind: "connect_wallet" },
  from_address: A,
  direction: "user_to_app",
  network: "Pi Testnet",
  status,
  transaction: null,
  ...over,
});

let db: Db;
let ada: User;
const addUser = async (username: string, over: Partial<User> = {}) =>
  (
    await db
      .insert(schema.users)
      .values({ piUid: `uid-${username}`, username, ...over })
      .returning()
  )[0];
const load = async (user: User) =>
  (await db.select().from(schema.users).where(eq(schema.users.id, user.id)))[0];
const links = () => db.select().from(schema.walletLinks);

beforeAll(async () => {
  db = await createPgliteDb();
});
beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await db.execute(sql`truncate table users cascade`);
  ada = await addUser("ada");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("connecting a wallet", () => {
  it("takes the wallet Pi says paid, and only once it's finished", async () => {
    const pi = fakePi(payment());
    await approveConnection(db, ada, "pay-1", pi);
    expect(await load(ada)).toMatchObject({ walletAddress: null, verifiedAt: null });

    expect(await completeConnection(db, ada, "pay-1", "tx-1", pi, NOW)).toBe(A);
    expect(pi.complete).toHaveBeenCalledWith("pay-1", "tx-1");
    expect(await load(ada)).toMatchObject({ walletAddress: A, verifiedAt: NOW });
    expect(await links()).toMatchObject([
      { userId: ada.id, piPaymentId: "pay-1", txid: "tx-1", linkedAt: NOW, network: "testnet" },
    ]);
  });

  it("can repeat every step without doing anything twice", async () => {
    const pi = fakePi(payment());
    await approveConnection(db, ada, "pay-1", pi);
    await approveConnection(db, ada, "pay-1", pi);
    await completeConnection(db, ada, "pay-1", "tx-1", pi, NOW);
    expect(await completeConnection(db, ada, "pay-1", "tx-1", pi)).toBe(A);
    expect(pi.approve).toHaveBeenCalledTimes(1);
    expect(pi.complete).toHaveBeenCalledTimes(1);
    expect(await links()).toHaveLength(1);
    expect((await load(ada)).verifiedAt).toEqual(NOW);
  });

  it.each<[string, Partial<PiPayment>]>([
    ["a smaller amount", { amount: 0.001 }],
    ["another purpose", { metadata: { kind: "pro" } }],
    ["no purpose", { metadata: null }],
    ["a payout", { direction: "app_to_user" }],
    ["the other network", { network: "Pi Network" }],
    ["a cancelled payment", { status: { ...status, user_cancelled: true } }],
    ["someone else's payment", { user_uid: "uid-eve" }],
    ["a different payment", { identifier: "pay-2" }],
  ])("refuses %s", async (_, over) => {
    const pi = { ...fakePi(), get: async () => payment(over) };
    await expect(approveConnection(db, ada, "pay-1", pi)).rejects.toThrow("payment_not_accepted");
    await expect(completeConnection(db, ada, "pay-1", "tx", pi)).rejects.toThrow(
      "payment_not_accepted",
    );
    expect(pi.approve).not.toHaveBeenCalled();
    expect(pi.complete).not.toHaveBeenCalled();
    expect((await load(ada)).walletAddress).toBeNull();
  });

  it("doesn't connect while Pi hasn't confirmed the transaction", async () => {
    const pi = fakePi(payment());
    await expect(completeConnection(db, ada, "pay-1", undefined, pi)).rejects.toThrow(
      "payment_not_finished",
    );
    pi.complete.mockResolvedValueOnce(
      payment({
        status: { ...status, developer_completed: true },
        transaction: { txid: "tx-1", verified: false },
      }),
    );
    await expect(completeConnection(db, ada, "pay-1", "tx-1", pi)).rejects.toThrow(
      "payment_not_finished",
    );
    expect(await load(ada)).toMatchObject({ walletAddress: null, verifiedAt: null });
  });

  it("gives a wallet to one person only, and stops before they pay if it can", async () => {
    await addUser("eve", { walletAddress: A });
    const pi = fakePi(payment());
    await expect(approveConnection(db, ada, "pay-1", pi)).rejects.toThrow("wallet_taken");
    expect(pi.approve).not.toHaveBeenCalled();

    // Pi named the wallet only afterwards. The payment is still finished.
    await expect(completeConnection(db, ada, "pay-1", "tx-1", pi)).rejects.toThrow("wallet_taken");
    expect(pi.complete).toHaveBeenCalled();
    expect(await load(ada)).toMatchObject({ walletAddress: null, verifiedAt: null });
  });

  it("gives a wallet to one of two people who pay at the same moment", async () => {
    const eve = await addUser("eve");
    const pi = fakePi(payment(), payment({ identifier: "pay-2", user_uid: "uid-eve" }));
    const results = await Promise.allSettled([
      completeConnection(db, ada, "pay-1", "tx-1", pi),
      completeConnection(db, eve, "pay-2", "tx-2", pi),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(String((results.find((r) => r.status === "rejected") as never)["reason"])).toContain(
      "wallet_taken",
    );
  });

  it("moves to another wallet, and an old payment can't move it back", async () => {
    const pi = fakePi(payment(), payment({ identifier: "pay-2", from_address: B }));
    await completeConnection(db, ada, "pay-1", "tx-1", pi, NOW);
    await db.update(schema.users).set({ walletFirstSeenAt: NOW });
    await completeConnection(db, ada, "pay-2", "tx-2", pi);
    expect(await load(ada)).toMatchObject({
      walletAddress: B,
      verifiedAt: NOW,
      walletFirstSeenAt: null,
    });
    expect(await completeConnection(db, ada, "pay-1", "tx-1", pi)).toBe(B);
    expect((await load(ada)).walletAddress).toBe(B);
  });

  it("survives signing in again while Pi keeps wallets to itself", async () => {
    await completeConnection(db, ada, "pay-1", "tx-1", fakePi(payment()), NOW);
    const identity = {
      uid: "uid-ada",
      username: "ada",
      preferredLanguage: null,
      wallets: null,
      migratedWallets: null,
    };
    const { user } = await startSession(db, identity, "en");
    expect(user).toMatchObject({ walletAddress: A, verifiedAt: NOW });
  });

  it("is forgotten when the account is deleted", async () => {
    await completeConnection(db, ada, "pay-1", "tx-1", fakePi(payment()), NOW);
    await deleteUser(db, await load(ada));
    expect(await links()).toHaveLength(0);
    expect((await load(ada)).walletAddress).toBeNull();
  });
});

describe("a payment left halfway", () => {
  it("is finished if the Pi had left", async () => {
    const pi = fakePi(payment({ transaction: { txid: "tx-1", verified: true } }));
    expect(await resumeConnection(db, ada, "pay-1", pi)).toBe(A);
    expect(pi.complete).toHaveBeenCalledWith("pay-1", "tx-1");
    expect(pi.cancel).not.toHaveBeenCalled();
  });

  it("is cancelled if it hadn't, and only by its owner", async () => {
    const pi = fakePi(payment());
    const eve = await addUser("eve");
    await expect(resumeConnection(db, eve, "pay-1", pi)).rejects.toThrow("payment_not_accepted");
    expect(await resumeConnection(db, ada, "pay-1", pi)).toBeNull();
    expect(await resumeConnection(db, ada, "pay-1", pi)).toBeNull();
    expect(pi.cancel).toHaveBeenCalledTimes(1);
  });
});

describe("Pi's payment server", () => {
  const answer = (code: number, body: unknown) => {
    const call = vi.fn(async () => new Response(JSON.stringify(body), { status: code }));
    vi.stubGlobal("fetch", call);
    return call;
  };
  beforeEach(() => vi.stubEnv("PI_NETWORK_API_KEY", "secret-key"));

  it("is asked with the app's key", async () => {
    const call = answer(200, { ...payment(), memo: "x", to_address: B, created_at: "now" });
    expect(await piPayments.complete("pay-1", "tx-1")).toMatchObject({ from_address: A });
    expect(call).toHaveBeenCalledWith(
      "https://api.minepi.com/v2/payments/pay-1/complete",
      expect.objectContaining({
        method: "POST",
        body: '{"txid":"tx-1"}',
        headers: expect.objectContaining({ authorization: "Key secret-key" }),
      }),
    );
  });

  it("turns refusals and surprises into plain errors, without logging the key", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    answer(404, { error: "payment_not_found" });
    await expect(piPayments.get("nope")).rejects.toThrow("payment_not_accepted");
    answer(500, null);
    await expect(piPayments.get("pay-1")).rejects.toThrow("pi_unavailable");
    answer(200, { hello: 1 });
    await expect(piPayments.get("pay-1")).rejects.toThrow("pi_unavailable");
    vi.stubEnv("PI_NETWORK_API_KEY", "");
    await expect(piPayments.get("pay-1")).rejects.toThrow("pi_api_key_missing");
    const logged = JSON.stringify([error.mock.calls, vi.mocked(console.warn).mock.calls]);
    expect(logged).not.toContain("secret-key");
  });
});

it("never calls someone verified on Test Pi", () => {
  expect(statusKey(true, "testnet")).toBe("testAccount");
  expect(statusKey(true, "mainnet")).toBe("verified");
  expect(statusKey(false, "mainnet")).toBe("unverified");
});
