import "server-only";
import { randomBytes } from "node:crypto";
import { Address, hash, Operation, StrKey, xdr, type Keypair } from "@stellar/stellar-sdk";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { ContractCallError, rpcServer, sendOperation } from "@/lib/chain/soroban";
import { schema, type Db } from "@/lib/db";
import { network as currentNetwork, type NetworkConfig } from "@/lib/pi/network";
import { ANCHOR_WASM } from "./anchor-wasm";
import { buildTree, leafOf } from "./merkle";

/**
 * Once a day, one fingerprint of everybody's record goes onto Pi's blockchain.
 * Anyone can then check that Amanah didn't change a record afterwards. Only the
 * fingerprint is public: no names, and nothing that has to be deleted later.
 */
const { trustAnchors, trustProofs, trustScores, users } = schema;

/** Unchanged records are saved again after this long, so the check stays recent. */
const REFRESH_MS = 7 * 86_400_000;
const SALT = hash(Buffer.from("amanah trust anchor 1"));

/** Exactly what gets fingerprinted, so keep the order and the names. */
export interface AnchoredRecord {
  v: 2;
  network: string;
  username: string;
  walletLinked: boolean;
  people: number;
  trades: number;
  problems: number;
  score: number;
}

export interface TrustProof {
  /** The text that was fingerprinted: an AnchoredRecord as JSON. */
  record: string;
  salt: string;
  path: string[];
  root: string;
  contract: string;
  number: number;
  txid: string;
  savedAt: string;
}

/** The contract's address follows from who creates it, so there's nothing to configure. */
export function anchorContract(net: NetworkConfig = currentNetwork): string | null {
  if (!net.rpcUrl || !net.appWallet) return null;
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(Buffer.from(net.passphrase)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: new Address(net.appWallet).toScAddress(),
          salt: SALT,
        }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXDR()));
}

/** Puts our contract on the blockchain, once. Returns its address. */
async function ensureContract(signer: Keypair, net: NetworkConfig): Promise<string> {
  const contract = anchorContract(net)!;
  const server = rpcServer(net);
  const exists = await server
    .getContractData(contract, xdr.ScVal.scvLedgerKeyContractInstance())
    .then(
      () => true,
      (error: { code?: unknown }) => {
        if (error?.code === 404) return false;
        throw error;
      },
    );
  if (exists) return contract;
  const wasm = Buffer.from(ANCHOR_WASM, "base64");
  await sendOperation(signer, Operation.uploadContractWasm({ wasm }), net);
  const { value } = await sendOperation(
    signer,
    Operation.createCustomContract({
      address: new Address(signer.publicKey()),
      wasmHash: hash(wasm),
      salt: SALT,
      constructorArgs: [new Address(signer.publicKey()).toScVal()],
    }),
    net,
  );
  if (value !== contract) throw new Error(`the trust contract is at ${value}, not ${contract}`);
  console.log(`[anchor] contract created at ${contract}`);
  return contract;
}

async function currentRecords(db: Db, net: NetworkConfig) {
  const rows = await db
    .select({ user: users, score: trustScores })
    .from(trustScores)
    .innerJoin(users, eq(users.id, trustScores.userId))
    .where(and(isNull(users.deletedAt), isNotNull(users.recordPublicAt)))
    .orderBy(users.id);
  return rows.map(({ user, score }) => ({
    userId: user.id,
    record: JSON.stringify({
      v: 2,
      network: net.id,
      username: user.username,
      walletLinked: user.walletAddress !== null && user.verifiedAt !== null,
      people: score.independentCounterparties,
      trades: score.settledTrades,
      problems: score.problems,
      score: Math.round(score.score * 10) / 10,
    } satisfies AnchoredRecord),
  }));
}

/** Writes a root to the contract and returns its number there. */
type Save = (
  root: string,
  people: number,
) => Promise<{ contract: string; number: number; txid: string }>;

const saveOnChain =
  (signer: Keypair, net: NetworkConfig): Save =>
  async (root, people) => {
    const contract = await ensureContract(signer, net);
    const { txid, value } = await sendOperation(
      signer,
      Operation.invokeContractFunction({
        contract,
        function: "anchor",
        args: [xdr.ScVal.scvBytes(Buffer.from(root, "hex")), xdr.ScVal.scvU32(people)],
      }),
      net,
    );
    if (typeof value !== "number") throw new ContractCallError("failed", "no number came back");
    return { contract, number: value, txid };
  };

/** Returns how many records were saved: 0 when nothing changed. */
export async function anchorRecords(
  db: Db,
  signer: Keypair | null,
  now = new Date(),
  net: NetworkConfig = currentNetwork,
  save: Save | null = signer && saveOnChain(signer, net),
): Promise<number> {
  const contract = anchorContract(net);
  if (!save || !contract) return 0;
  const records = await currentRecords(db, net);
  if (records.length === 0) return 0;

  const [last] = await db
    .select()
    .from(trustAnchors)
    .where(eq(trustAnchors.contractId, contract))
    .orderBy(desc(trustAnchors.number))
    .limit(1);
  if (last && now.getTime() - last.createdAt.getTime() < REFRESH_MS) {
    const kept = await db.select().from(trustProofs).where(eq(trustProofs.anchorId, last.id));
    const before = new Map(kept.map((row) => [row.userId, row.record]));
    const same =
      kept.length === records.length &&
      records.every(({ userId, record }) => before.get(userId) === record);
    if (same) return 0;
  }

  const salts = records.map(() => randomBytes(16).toString("hex"));
  const leaves = await Promise.all(records.map(({ record }, i) => leafOf(record, salts[i])));
  const { root, paths } = await buildTree(leaves);
  const saved = await save(root, records.length);

  await db.transaction(async (tx) => {
    const [anchor] = await tx
      .insert(trustAnchors)
      .values({
        contractId: saved.contract,
        number: saved.number,
        root,
        people: records.length,
        txid: saved.txid,
        createdAt: now,
      })
      .returning();
    await tx.delete(trustProofs);
    const rows = records.map((row, i) => ({
      ...row,
      anchorId: anchor.id,
      salt: salts[i],
      path: paths[i],
    }));
    for (let i = 0; i < rows.length; i += 500) {
      await tx.insert(trustProofs).values(rows.slice(i, i + 500));
    }
    // Someone may have deleted their data while the blockchain was busy.
    await tx
      .delete(trustProofs)
      .where(
        inArray(
          trustProofs.userId,
          tx.select({ id: users.id }).from(users).where(isNotNull(users.deletedAt)),
        ),
      );
  });
  return records.length;
}

/** What someone needs to check this person's record themselves. */
export async function proofOf(db: Db, userId: string): Promise<TrustProof | null> {
  const [row] = await db
    .select({ proof: trustProofs, anchor: trustAnchors })
    .from(trustProofs)
    .innerJoin(trustAnchors, eq(trustAnchors.id, trustProofs.anchorId))
    .where(eq(trustProofs.userId, userId))
    .limit(1);
  if (!row) return null;
  const { proof, anchor } = row;
  return {
    record: proof.record,
    salt: proof.salt,
    path: proof.path,
    root: anchor.root,
    contract: anchor.contractId,
    number: anchor.number,
    txid: anchor.txid,
    savedAt: anchor.createdAt.toISOString(),
  };
}
