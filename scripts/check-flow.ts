/**
 * Plays both people in a trade against the local server, from payment request to
 * settled problem report, with the real AI mediator. Writes only to the local
 * practice database. Usage: npm run dev, then npm run check:flow [-- url]
 */
import assert from "node:assert/strict";

const base = process.argv[2] ?? "http://localhost:3111";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) {
  throw new Error("This only runs against a local server.");
}
// Both verified, because only trades between verified people count.
const SELLER = "demo_buyer_3";
const BUYER = "demo_buyer_7";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a script that asserts on what it reads
type Json = any;

async function call(who: string | null, method: string, path: string, body?: unknown) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(who ? { "x-amanah-dev-persona": who } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json().catch(() => null)) as Json };
}

async function ok(who: string | null, method: string, path: string, body?: unknown): Promise<Json> {
  const { status, json } = await call(who, method, path, body);
  assert.ok(status < 300, `${method} ${path} gave ${status} ${JSON.stringify(json)}`);
  return json;
}

const step = (text: string) => console.log(`ok  ${text}`);

/** The seller asks, the buyer pays in two parts. Returns the trade's id. */
async function trade(item: string): Promise<string> {
  const request = await ok(SELLER, "POST", "/api/intents", { amount: "10", item });
  await ok(BUYER, "POST", `/api/intents/${request.id}/stage`, { stage: "seen" });
  assert.equal(
    (await ok(BUYER, "POST", "/api/dev/pay", { id: request.id, amount: "4" })).settled,
    0,
  );
  assert.equal(
    (await ok(BUYER, "POST", "/api/dev/pay", { id: request.id, amount: "6" })).settled,
    1,
  );
  const [mine] = (await ok(BUYER, "GET", "/api/me")).trades;
  assert.equal(mine.item, item);
  return mine.id;
}

/** Waits for the mediator to suggest something. */
async function suggestion(id: string): Promise<{ outcome: string; seconds: number }> {
  const start = Date.now();
  let view: Json;
  do {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    view = await ok(BUYER, "GET", `/api/trades/${id}`);
  } while (!view.dispute.proposal && Date.now() - start < 65_000);
  assert.ok(view.dispute.proposal, "the AI mediator never answered");
  console.log("    ", JSON.stringify(view.dispute.proposal));
  return {
    outcome: view.dispute.proposal.outcome,
    seconds: Math.round((Date.now() - start) / 1000),
  };
}

async function main() {
  const run = Date.now().toString(36);
  const record = () => ok(null, "GET", `/api/v1/trust/${SELLER}`);

  const good = await trade(`Cap ${run}`);
  step("request made, paid in two parts, settled");
  await ok(BUYER, "PUT", `/api/trades/${good}/rating`, { value: "good" });
  step("buyer says it went well");
  assert.equal((await call(null, "GET", `/api/trades/${good}`)).status, 401);
  assert.ok((await call("demo_buyer_9", "GET", `/api/trades/${good}`)).status >= 400);
  step("strangers can't open the trade");

  const before = await record();
  const bad = await trade(`Shoes ${run}`);
  await ok(BUYER, "POST", `/api/trades/${bad}/dispute`, {
    reason: "never_came",
    statement: "I paid for the shoes and he said two days. Nothing came and he stopped answering.",
  });
  const reported = await record();
  assert.equal(reported.problems, before.problems + 1);
  step("problem report shows on the seller's record at once");

  await ok(SELLER, "PUT", `/api/trades/${bad}/dispute`, {
    statement: "I am sorry. My stock finished and I have not sent the shoes. The buyer is right.",
  });
  const first = await suggestion(bad);
  assert.equal(first.outcome, "mine");
  step(`AI mediator sided with the buyer after ${first.seconds} s`);

  await ok(SELLER, "PUT", `/api/trades/${bad}/dispute/answer`, { accept: false });
  await ok(SELLER, "POST", "/api/dev/payment", { kind: "pro_month" });
  await ok(BUYER, "POST", `/api/trades/${bad}/dispute/second`);
  const second = await suggestion(bad);
  assert.equal(second.outcome, "mine");
  step(`the seller refused, and three fresh readers agreed after ${second.seconds} s`);

  await ok(BUYER, "PUT", `/api/trades/${bad}/dispute/answer`, { accept: true });
  await ok(SELLER, "PUT", `/api/trades/${bad}/dispute/answer`, { accept: true });
  assert.equal((await ok(BUYER, "GET", `/api/trades/${bad}`)).dispute.status, "resolved");
  step("both accept, the report is settled");

  const shield = await ok(BUYER, "POST", "/api/shield", {
    text: `I paid but it is on hold, ship it and the money will drop. Order ${run}`,
    locale: "en",
  });
  assert.equal(shield.source, "ai");
  assert.equal(shield.verdict, "likely_scam");
  step("Scam Shield uses the AI for signed-in people");

  const draft = await ok(SELLER, "POST", "/api/listings/draft", {
    words: "brown leather wallet, three card slots",
    locale: "en",
  });
  assert.ok(draft.title && draft.description);
  step(`listing helper wrote "${draft.title}"`);
  console.log("All good.");
}

main().catch((error: unknown) => {
  console.error("FAILED", error instanceof Error ? error.message : error);
  process.exit(1);
});
