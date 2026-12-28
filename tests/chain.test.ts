import {
  Account,
  Contract,
  Keypair,
  nativeToScVal,
  Address,
  Operation,
  Asset,
  rpc,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getProof, getReport, signalsOf } from "@/lib/api/public";
import { appSigner } from "@/lib/chain/soroban";
import { anchorKey, checkRecord, rootIn } from "@/lib/client/check-record";
import { createPgliteDb, schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { choosePlan, keepRenewal, refreshRenewal, renewalOf } from "@/lib/payments/renewal";
import { NETWORKS } from "@/lib/pi/network";
import { anchorContract, anchorRecords } from "@/lib/trust/anchor";
import { buildTree, leafOf, rootFrom } from "@/lib/trust/merkle";
import { deleteUser } from "@/lib/users/service";
import { readPayment, takePayment } from "@/lib/x402/pay";
import { piToken, requirements } from "@/lib/x402/terms";

const NOW = new Date("2026-12-24T10:00:00Z");
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const { agentPayments, trustProofs, trustScores, users } = schema;
const agent = Keypair.random();

let db: Db;
const addUser = async (username: string, over: Partial<User> = {}) =>
  (
    await db
      .insert(users)
      .values({ piUid: `uid-${username}`, username, recordPublicAt: NOW, ...over })
      .returning()
  )[0];
const addScore = (userId: string, people: number) =>
  db.insert(trustScores).values({
    userId,
    score: people * 3.14159,
    independentCounterparties: people,
    settledTrades: people + 1,
    cities: 1,
    daysActive: 9,
    problems: 0,
    explanation: "",
    flags: [],
    computedAt: NOW,
  });

beforeAll(async () => {
  db = await createPgliteDb();
});
beforeEach(async () => {
  await db.execute(sql`truncate users, agent_payments, trust_anchors cascade`);
});

describe("the tree of records", () => {
  it("leads from every record to the same root, whatever their number", async () => {
    for (const size of [1, 2, 3, 5, 8, 13]) {
      const leaves = await Promise.all(
        Array.from({ length: size }, (_, i) => leafOf(`record ${i}`, "00".repeat(16))),
      );
      const { root, paths } = await buildTree(leaves);
      for (const [i, leaf] of leaves.entries()) expect(await rootFrom(leaf, paths[i])).toBe(root);
      if (size > 1) expect(await rootFrom(leaves[0], paths[1])).not.toBe(root);
    }
  });

  it("does the same sums as the contract", async () => {
    // The same numbers are in contracts/trust-anchor/src/test.rs.
    const leaves = await Promise.all(["a", "b", "c"].map((text) => leafOf(text, "01".repeat(16))));
    const { root } = await buildTree(leaves);
    expect({ leaf: leaves[0], root }).toMatchInlineSnapshot(`
      {
        "leaf": "53785934feba7ae00b8bfaaa0729335ace752d10921a3518bcf739a5af4104a3",
        "root": "d4a4fcd6a1be1b9650dd86e1cfdbdf2aa6623bae4a5a6ff64a52af327fa3a108",
      }
    `);
  });
});

describe("saving records on the blockchain", () => {
  const contract = anchorContract(NETWORKS.testnet)!;
  let number = 0;
  const save = vi.fn(async () => ({ contract, number: number++, txid: "tx" }));
  const anchor = (now = NOW) => anchorRecords(db, null, now, NETWORKS.testnet, save);
  beforeEach(() => {
    number = 0;
    save.mockClear();
  });

  it("saves everyone once, and again only after a change or a week", async () => {
    const [ada, bola] = [await addUser("ada"), await addUser("bola")];
    await addScore(ada.id, 4);
    await addScore(bola.id, 2);
    expect(await anchor()).toBe(2);
    expect(await anchor(later(1))).toBe(0);
    await db.update(trustScores).set({ problems: 1 }).where(eq(trustScores.userId, bola.id));
    expect(await anchor(later(2))).toBe(2);
    expect(await anchor(later(8))).toBe(0);
    expect(await anchor(later(10))).toBe(2);
    expect(save).toHaveBeenCalledTimes(3);

    const proof = await getProof(db, "Ada");
    expect(proof).toMatchObject({ contract, number: 2 });
    expect(JSON.parse(proof.record)).toMatchObject({ username: "ada", people: 4, score: 12.6 });
    expect(await rootFrom(await leafOf(proof.record, proof.salt), proof.path)).toBe(proof.root);
  });

  it("forgets the record of someone who deletes their data", async () => {
    const ada = await addUser("ada");
    await addScore(ada.id, 4);
    await anchor();
    await deleteUser(db, ada, NOW);
    expect(await db.select().from(trustProofs)).toEqual([]);
    expect(await anchor(later(1))).toBe(0);
    await expect(getProof(db, "ada")).rejects.toMatchObject({ reason: "user_not_found" });
  });

  it("does nothing without a wallet to sign with, or on Mainnet", async () => {
    await addScore((await addUser("ada")).id, 4);
    expect(await anchorRecords(db, null, NOW)).toBe(0);
    expect(await anchorRecords(db, null, NOW, NETWORKS.mainnet, save)).toBe(0);
  });

  it("is checked on the phone against Pi's own server", async () => {
    await addScore((await addUser("ada")).id, 4);
    await addScore((await addUser("bola")).id, 2);
    await anchor();
    const proof = await getProof(db, "ada");
    const key = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contract).toScAddress(),
        key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Anchor"), xdr.ScVal.scvU32(300)]),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
    expect(anchorKey(contract, 300)).toBe(Buffer.from(key.toXDR()).toString("base64"));

    const stored = (root: string) =>
      Buffer.from(
        nativeToScVal(
          { people: 2, root: Buffer.from(root, "hex"), time: 1n },
          { type: { people: ["symbol", "u32"], root: ["symbol"], time: ["symbol", "u64"] } },
        ).toXDR(),
      ).toString("base64");
    expect(rootIn(stored(proof.root))).toBe(proof.root);
    expect(rootIn(btoa("nothing here"))).toBeNull();

    const answer = (entries: object[], served = proof) =>
      vi.stubGlobal("fetch", async (url: string) =>
        Response.json(url.startsWith("/api/") ? served : { result: { entries } }),
      );
    answer([{ xdr: stored(proof.root) }]);
    expect(await checkRecord("ada")).toMatchObject({ matches: true, record: { people: 4 } });
    answer([{ xdr: stored("ab".repeat(32)) }]);
    expect(await checkRecord("ada")).toMatchObject({ matches: false });
    answer([]);
    expect(await checkRecord("ada")).toMatchObject({ matches: false });
    answer([{ xdr: stored(proof.root) }], {
      ...proof,
      record: proof.record.replace('"people":4', '"people":40'),
    });
    expect(await checkRecord("ada")).toMatchObject({ matches: false });
    // Somebody else's record is genuine too, but it isn't this one.
    answer([{ xdr: stored(proof.root) }], await getProof(db, "bola"));
    expect(await checkRecord("ada")).toMatchObject({ matches: false });
    vi.unstubAllGlobals();
  });
});

describe("a payment from an agent", () => {
  const wanted = requirements(NETWORKS.testnet)!;
  const transfer = (over: { from?: string; to?: string; amount?: bigint; token?: string } = {}) =>
    new Contract(over.token ?? piToken(NETWORKS.testnet)).call(
      "transfer",
      new Address(over.from ?? agent.publicKey()).toScVal(),
      new Address(over.to ?? wanted.payTo).toScVal(),
      nativeToScVal(over.amount ?? 100_000n, { type: "i128" }),
    );
  const pay = (
    operations: xdr.Operation[] = [transfer()],
    { signer = agent, seconds = 100, sequence = "1", net = "Pi Testnet" } = {},
  ) => {
    const builder = new TransactionBuilder(new Account(agent.publicKey(), sequence), {
      fee: "200000",
      networkPassphrase: net,
      timebounds: { minTime: 0, maxTime: Math.floor(NOW.getTime() / 1000) + seconds },
    });
    operations.forEach((operation) => builder.addOperation(operation));
    const tx = builder.build();
    tx.sign(signer);
    return { x402Version: 2, accepted: wanted, payload: { transaction: tx.toXDR() } };
  };
  const reason = (payment: unknown) => {
    try {
      readPayment(payment, NETWORKS.testnet, NOW);
      return "accepted";
    } catch (error) {
      return (error as Error).message;
    }
  };

  it("is taken only for the exact price, to us, signed by who pays", () => {
    expect(reason(pay())).toBe("accepted");
    expect(reason(null)).toBe("invalid_payload");
    expect(reason({ ...pay(), x402Version: 1 })).toBe("invalid_payload");
    expect(reason({ ...pay(), accepted: { ...wanted, network: "stellar:testnet" } })).toBe(
      "wrong_network",
    );
    expect(reason({ ...pay(), payload: { transaction: "AAAA" } })).toBe("invalid_transaction");
    expect(reason(pay([transfer({ amount: 99_999n })]))).toBe("wrong_amount");
    expect(reason(pay([transfer({ to: Keypair.random().publicKey() })]))).toBe("wrong_recipient");
    expect(reason(pay([transfer({ from: Keypair.random().publicKey() })]))).toBe("payer_mismatch");
    expect(reason(pay([transfer({ token: anchorContract(NETWORKS.testnet)! })]))).toBe(
      "not_a_single_transfer",
    );
    expect(reason(pay([transfer(), transfer()]))).toBe("not_a_single_transfer");
    const classic = Operation.payment({
      destination: wanted.payTo,
      asset: Asset.native(),
      amount: "0.01",
    });
    expect(reason(pay([classic]))).toBe("not_a_single_transfer");
    expect(reason(pay(undefined, { signer: Keypair.random() }))).toBe("invalid_signature");
    // Signed for another network, so its signature means nothing here.
    expect(reason(pay(undefined, { net: "Pi Network" }))).toBe("invalid_signature");
    expect(reason(pay(undefined, { seconds: -1 }))).toBe("payment_expired");
    expect(reason(pay(undefined, { seconds: 3600 }))).toBe("valid_too_long");
  });

  const { SUCCESS, FAILED, NOT_FOUND } = rpc.Api.GetTransactionStatus;
  function chain({ result = SUCCESS as string, sent = "PENDING" } = {}) {
    const known = new Map<string, string>();
    return {
      known,
      sendTransaction: vi.fn(async (tx: { hash(): Uint8Array }) => {
        if (sent === "PENDING") known.set(Buffer.from(tx.hash()).toString("hex"), result);
        return { status: sent };
      }),
      getTransaction: vi.fn(async (hash: string) => ({ status: known.get(hash) ?? NOT_FOUND })),
    };
  }
  const take = (
    server: ReturnType<typeof chain>,
    payment: unknown,
    resource = "report:ada",
    now = NOW,
  ) =>
    takePayment(db, payment, resource, {
      now,
      net: NETWORKS.testnet,
      server: server as never,
      wait: { attempts: 2, pauseMs: 1 },
    });

  it("buys one answer, which can be asked for again if it got lost", async () => {
    const server = chain();
    const payment = pay();
    const receipt = await take(server, payment);
    expect(receipt).toMatchObject({ success: true, payer: agent.publicKey(), amount: "100000" });
    expect(await take(server, payment, "report:ada", later(0.01))).toEqual(receipt);
    expect(server.sendTransaction).toHaveBeenCalledTimes(1);
    await expect(take(server, payment, "report:bola")).rejects.toThrow("payment_already_used");
    await expect(take(server, payment, "report:ada", later(1))).rejects.toThrow(
      "payment_already_used",
    );
    expect(await db.select().from(agentPayments)).toMatchObject([
      { amount: "0.0100000", status: "settled" },
    ]);
  });

  it("can't be copied from the blockchain", async () => {
    const server = chain();
    const payment = pay();
    server.known.set(readPayment(payment, NETWORKS.testnet, NOW).hash, SUCCESS);
    await expect(take(server, payment)).rejects.toThrow("payment_already_used");
    expect(server.sendTransaction).not.toHaveBeenCalled();
  });

  it("gives nothing when the payment doesn't go through", async () => {
    await expect(take(chain({ result: FAILED }), pay())).rejects.toThrow("payment_failed");
    await expect(take(chain({ result: FAILED }), pay())).rejects.toThrow("payment_failed");
    // Not taken at all, so the same one may be tried again.
    const other = pay(undefined, { sequence: "2" });
    await expect(take(chain({ sent: "ERROR" }), other)).rejects.toThrow("payment_rejected");
    await expect(take(chain(), other)).resolves.toMatchObject({ success: true });
  });

  it("carries on with a payment that took too long", async () => {
    const slow = chain({ result: NOT_FOUND });
    const payment = pay();
    await expect(take(slow, payment)).rejects.toMatchObject({
      reason: "payment_in_progress",
      retryAfter: 5,
    });
    slow.known.set(readPayment(payment, NETWORKS.testnet, NOW).hash, SUCCESS);
    await expect(take(slow, payment, "report:ada", later(0.01))).resolves.toMatchObject({
      success: true,
    });
    expect(slow.sendTransaction).toHaveBeenCalledTimes(1);
  });

  it("is off where Pi has no contracts yet", () => {
    expect(requirements(NETWORKS.mainnet)).toBeNull();
  });
});

describe("the report an agent buys", () => {
  const trust = {
    walletLinked: true,
    memberSince: later(-200).toISOString(),
    settledTrades: 30,
    independentCounterparties: 20,
    problems: 0,
    earlierProblems: 0,
    latestProblem: null,
  };
  it("says what matters in codes", () => {
    const month = [{ month: "2026-12" }];
    expect(signalsOf(trust, month, NOW)).toEqual(["well_known"]);
    expect(signalsOf(trust, [{ month: "2026-06" }], NOW)).toEqual(["quiet_lately", "well_known"]);
    const problem = {
      at: later(-10).toISOString(),
      reason: null,
      state: "waiting" as const,
      givenBack: false,
    };
    expect(signalsOf({ ...trust, problems: 1, latestProblem: problem }, month, NOW)).toEqual([
      "recent_problem",
      "unanswered_problem",
    ]);
    expect(
      signalsOf(
        {
          ...trust,
          walletLinked: false,
          memberSince: NOW.toISOString(),
          settledTrades: 0,
          independentCounterparties: 0,
        },
        [],
        NOW,
      ),
    ).toEqual(["no_record", "wallet_not_linked", "new_here"]);
  });
  it("exists only for people on Amanah", async () => {
    await addUser("ada");
    await addUser("shy", { recordPublicAt: null });
    await expect(getReport(db, "shy", NOW)).rejects.toMatchObject({ reason: "record_private" });
    expect(await getReport(db, "ada", NOW)).toMatchObject({ months: [], proof: null });
    await expect(getReport(db, "nobody", NOW)).rejects.toMatchObject({ reason: "user_not_found" });
  });
});

describe("Pro that renews by itself", () => {
  const wallet = agent.publicKey();
  const plan = { serviceId: "9", months: 5 };
  const service = {
    service_id: 9n,
    price: 10_000_000n,
    period_secs: 2_629_746n,
    trial_period_secs: 0n,
    is_active: true,
  };
  const at = (days: number) => BigInt(Math.floor(later(days).getTime() / 1000));
  const sub = {
    sub_id: 3n,
    service_id: 9n,
    subscriber: wallet,
    price: 10_000_000n,
    auto_renew: true,
    service_end_ts: at(30),
    trial_end_ts: 0n,
    created_at: at(0),
  };
  const ask =
    (subs: object[], months = 5n) =>
    async (method: string) =>
      method === "get_sub_reservation" ? months * 10_000_000n : subs;
  const load = async (user: User) =>
    (await db.select().from(users).where(eq(users.id, user.id)))[0];

  it("uses only a monthly plan at the price people are shown", () => {
    expect(choosePlan([service])).toEqual(plan);
    expect(choosePlan([service, { ...service, service_id: 10n }])?.serviceId).toBe("10");
    for (const wrong of [{ price: 20_000_000n }, { period_secs: 604_800n }, { is_active: false }]) {
      expect(choosePlan([{ ...service, ...wrong }])).toBeNull();
    }
  });

  it("gives Pro for what the blockchain says was paid", async () => {
    const ada = await addUser("ada", { walletAddress: wallet });
    await refreshRenewal(db, ada, { now: NOW, plan, ask: ask([sub]) });
    const pro = await load(ada);
    // A day and a half more, because renewals are collected once a day.
    expect(pro.proUntil).toEqual(later(31.5));
    expect(await renewalOf(db, pro, NOW)).toEqual({
      subId: "3",
      wallet,
      on: true,
      endsAt: later(30).toISOString(),
      monthsLeft: 5,
      needsApproval: false,
    });
    expect(await renewalOf(db, pro, later(31))).not.toBeNull();
    expect(await renewalOf(db, pro, later(32))).toBeNull();
  });

  it("never gives it for someone else's wallet, another plan or no wallet", async () => {
    const ada = await addUser("ada", { walletAddress: wallet });
    const other = { ...sub, subscriber: Keypair.random().publicKey() };
    await refreshRenewal(db, ada, {
      now: NOW,
      plan,
      ask: ask([other, { ...sub, service_id: 8n }]),
    });
    await refreshRenewal(db, await addUser("bola"), { now: NOW, plan, ask: ask([sub]) });
    expect((await load(ada)).proUntil).toBeNull();
  });

  it("follows the wallet that pays, also after they connect another one", async () => {
    const ada = await addUser("ada", { walletAddress: wallet });
    await refreshRenewal(db, ada, { now: NOW, plan, ask: ask([sub]) });
    await db
      .update(users)
      .set({ walletAddress: Keypair.random().publicKey() })
      .where(eq(users.id, ada.id));
    const moved = await load(ada);
    await refreshRenewal(db, moved, {
      now: later(30),
      plan,
      ask: async (method) => {
        if (method === "get_sub_reservation") return 40_000_000n;
        return [{ ...sub, service_end_ts: at(60) }];
      },
    });
    expect((await load(ada)).proUntil).toEqual(later(61.5));
    expect(await renewalOf(db, moved, later(30))).toMatchObject({ wallet, on: true });
  });

  it("keeps days someone already has, and says when an approval runs out", async () => {
    const ada = await addUser("ada", { walletAddress: wallet, proUntil: later(90) });
    await refreshRenewal(db, ada, { now: NOW, plan, ask: ask([{ ...sub, auto_renew: false }]) });
    expect((await load(ada)).proUntil).toEqual(later(90));
    expect(await renewalOf(db, ada, NOW)).toMatchObject({
      on: false,
      monthsLeft: 0,
      needsApproval: false,
    });

    await refreshRenewal(db, ada, { now: NOW, plan, ask: ask([sub], 0n) });
    expect(await renewalOf(db, ada, NOW)).toMatchObject({ on: true, needsApproval: true });

    // Approved long ago: some months are left, but the approval itself ends.
    const old = { ...sub, sub_id: 4n, created_at: at(-160) };
    await refreshRenewal(db, ada, { now: NOW, plan, ask: ask([old], 1n) });
    expect(await renewalOf(db, ada, NOW)).toMatchObject({ needsApproval: true });
    await refreshRenewal(db, ada, { now: NOW, plan, ask: ask([old], 5n), extended: true });
    await refreshRenewal(db, ada, { now: later(1), plan, ask: ask([old], 5n) });
    expect(await renewalOf(db, ada, NOW)).toMatchObject({ needsApproval: false });
  });

  it("doesn't bring back someone who deleted their data", async () => {
    const ada = await addUser("ada", { walletAddress: wallet });
    await refreshRenewal(db, ada, { now: NOW, plan, ask: ask([sub]) });
    await deleteUser(db, ada, NOW);
    await keepRenewal(
      db,
      ada.id,
      {
        ...sub,
        sub_id: "3",
        service_id: "9",
        service_end_ts: Number(at(30)),
        trial_end_ts: 0,
        created_at: Number(at(0)),
      },
      5,
      NOW,
    );
    expect((await load(ada)).proUntil).toBeNull();
    expect(await db.select().from(schema.proRenewals)).toEqual([]);
  });
});

describe("Amanah's own wallet", () => {
  it("signs only with the seed of the wallet that is ours, and never logs it", () => {
    const seen = vi.spyOn(console, "error").mockImplementation(() => {});
    const ours = Keypair.random();
    const net = { ...NETWORKS.testnet, appWallet: ours.publicKey() };
    vi.stubEnv("PI_WALLET_SEED", ` ${ours.secret()}\n`);
    expect(appSigner(net)?.publicKey()).toBe(ours.publicKey());
    expect(appSigner(NETWORKS.testnet)).toBeNull();
    expect(appSigner(NETWORKS.mainnet)).toBeNull();
    vi.stubEnv("PI_WALLET_SEED", "SABC");
    expect(appSigner(net)).toBeNull();
    const logged = JSON.stringify(seen.mock.calls);
    expect(logged).not.toContain(ours.secret());
    expect(logged).not.toContain("SABC");
    vi.unstubAllEnvs();
    seen.mockRestore();
  });
});
