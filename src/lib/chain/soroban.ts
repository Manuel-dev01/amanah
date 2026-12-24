import "server-only";
import {
  Account,
  Contract,
  Keypair,
  rpc,
  scValToNative,
  TransactionBuilder,
  type Transaction,
  type xdr,
} from "@stellar/stellar-sdk";
import { network as currentNetwork, type NetworkConfig } from "@/lib/pi/network";

/** Calls to smart contracts. On Pi these exist only on Testnet for now. */

export class ContractCallError extends Error {
  constructor(
    readonly code: "refused" | "rejected" | "failed" | "not_confirmed",
    message: string,
    readonly txid?: string,
  ) {
    super(message);
    this.name = "ContractCallError";
  }
}

/** The highest fee we offer to be included, in stroops. Pi's minimum is 0.01 Pi. */
const INCLUSION_FEE = "100000";
const VALID_SECONDS = 120;
/** Any valid address works as the caller of a read. */
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

export function rpcServer(net: NetworkConfig = currentNetwork): rpc.Server {
  if (!net.rpcUrl) throw new Error(`Pi ${net.id} has no smart contracts yet`);
  return new rpc.Server(net.rpcUrl, { timeout: 15_000 });
}

function build(source: Account, operation: xdr.Operation, net: NetworkConfig): Transaction {
  return new TransactionBuilder(source, {
    fee: INCLUSION_FEE,
    networkPassphrase: net.passphrase,
  })
    .addOperation(operation)
    .setTimeout(VALID_SECONDS)
    .build();
}

/** Asks a contract something. Nothing is signed, sent or paid. */
export async function readContract(
  contractId: string,
  method: string,
  args: xdr.ScVal[] = [],
  net: NetworkConfig = currentNetwork,
): Promise<unknown> {
  const tx = build(new Account(NOBODY, "0"), new Contract(contractId).call(method, ...args), net);
  const answer = await rpcServer(net).simulateTransaction(tx);
  if (rpc.Api.isSimulationError(answer)) {
    throw new ContractCallError("refused", `${method}: ${answer.error.slice(0, 300)}`);
  }
  return answer.result ? scValToNative(answer.result.retval) : null;
}

/** Signs one operation as `signer`, sends it and waits for the result. */
export async function sendOperation(
  signer: Keypair,
  operation: xdr.Operation,
  net: NetworkConfig = currentNetwork,
): Promise<{ txid: string; value: unknown }> {
  const server = rpcServer(net);
  const source = await server.getAccount(signer.publicKey());
  const draft = build(source, operation, net);
  let tx: Transaction;
  try {
    tx = await server.prepareTransaction(draft);
  } catch (error) {
    throw new ContractCallError(
      "refused",
      String((error as Error)?.message ?? error).slice(0, 300),
    );
  }
  tx.sign(signer);
  const { value } = await sendAndWait(tx, server);
  return { txid: Buffer.from(tx.hash()).toString("hex"), value };
}

/** Sends a signed transaction. Safe to repeat: the network takes each one once. */
export async function sendAndWait(
  tx: Transaction,
  server: Pick<rpc.Server, "sendTransaction" | "getTransaction">,
  { attempts = 25, pauseMs = 1500 } = {},
): Promise<{ value: unknown }> {
  const txid = Buffer.from(tx.hash()).toString("hex");
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
    const why = sent.errorResult?.result?.type ?? sent.status;
    throw new ContractCallError("rejected", `not taken: ${why}`, txid);
  }
  for (let i = 0; i < attempts; i++) {
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
    const found = await server.getTransaction(txid);
    if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return { value: found.returnValue ? scValToNative(found.returnValue) : null };
    }
    if (found.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new ContractCallError("failed", "failed on the blockchain", txid);
    }
  }
  throw new ContractCallError("not_confirmed", "sent, but not confirmed yet", txid);
}

/**
 * Amanah's own wallet, for its own business only: collecting renewals of Pro
 * and saving fingerprints. It never holds or moves anyone else's Pi. Null when
 * this deployment doesn't have the seed.
 */
export function appSigner(net: NetworkConfig = currentNetwork): Keypair | null {
  const seed = process.env.PI_WALLET_SEED?.trim();
  if (!seed || !net.appWallet || !net.rpcUrl) return null;
  let signer: Keypair;
  try {
    signer = Keypair.fromSecret(seed);
  } catch {
    // Never the error itself, which could repeat part of the seed.
    console.error(
      "[chain] PI_WALLET_SEED isn't a wallet seed: it starts with S and has 56 letters",
    );
    return null;
  }
  if (signer.publicKey() !== net.appWallet) {
    console.error("[chain] PI_WALLET_SEED belongs to another wallet than Amanah's");
    return null;
  }
  return signer;
}
