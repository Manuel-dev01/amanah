/**
 * An AI agent's side of a paid report: asks, reads the price, signs a payment
 * and asks again. Uses only what the answer says, so it also shows other
 * developers how it works.
 *   npm run agent:demo -- amina_stores [https://getamanah.vercel.app]
 * AGENT_WALLET_SEED must be the seed of a wallet with a little Test Pi. Without
 * it, the script stops after the price.
 */
import {
  Address,
  Contract,
  Keypair,
  nativeToScVal,
  rpc,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import type { PaymentRequired, PaymentReceipt } from "@/lib/x402/terms";

const [username = "amina_stores", base = "http://localhost:3000"] = process.argv.slice(2);
const url = `${base}/api/v1/report/${encodeURIComponent(username)}`;
/** More than this, and the agent walks away. */
const MOST = 100_000n;

const decode = (header: string) => JSON.parse(Buffer.from(header, "base64").toString("utf8"));

async function main() {
  const first = await fetch(url);
  if (first.status !== 402) {
    console.log(first.status, await first.text());
    return;
  }
  const required = decode(first.headers.get("payment-required")!) as PaymentRequired;
  const [terms] = required.accepts;
  console.log(`Price: ${Number(terms.amount) / 1e7} ${terms.extra.name} to ${terms.payTo}`);

  const seed = process.env.AGENT_WALLET_SEED?.trim();
  if (!seed) return console.log("Set AGENT_WALLET_SEED to pay and get the report.");
  if (terms.network !== "stellar:pi-testnet") throw new Error("this example only spends Test Pi");
  if (BigInt(terms.amount) > MOST) throw new Error("too expensive");

  const agent = Keypair.fromSecret(seed);
  const server = new rpc.Server(String(terms.extra.rpcUrl));
  const draft = new TransactionBuilder(await server.getAccount(agent.publicKey()), {
    fee: "100000",
    networkPassphrase: String(terms.extra.networkPassphrase),
  })
    .addOperation(
      new Contract(terms.asset).call(
        "transfer",
        new Address(agent.publicKey()).toScVal(),
        new Address(terms.payTo).toScVal(),
        nativeToScVal(BigInt(terms.amount), { type: "i128" }),
      ),
    )
    .setTimeout(terms.maxTimeoutSeconds)
    .build();
  const payment = await server.prepareTransaction(draft);
  payment.sign(agent);

  const signed = {
    x402Version: 2,
    resource: required.resource,
    accepted: terms,
    payload: { transaction: payment.toXDR() },
  };
  const paid = await fetch(url, {
    headers: { "payment-signature": Buffer.from(JSON.stringify(signed)).toString("base64") },
  });
  const receipt = paid.headers.get("payment-response");
  if (receipt) console.log("Paid in", (decode(receipt) as PaymentReceipt).transaction);
  console.log(paid.status, JSON.stringify(await paid.json(), null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
