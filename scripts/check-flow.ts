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
// Both have linked their wallets, so what the buyer says counts in full.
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

/** Paying without a memo, and what each word does to the record. */
async function word(run: string) {
  const record = () => ok(null, "GET", `/api/v1/trust/${SELLER}`);
  const before = await record();
  const item = `Hat ${run}`;
  const request = await ok(SELLER, "POST", "/api/intents", { amount: "3", item });
  assert.match(request.payAmount, /^3\.00\d\d$/);
  const pay = (body: object) =>
    ok(BUYER, "POST", "/api/dev/pay", { id: request.id, memo: false, ...body });
  await ok(BUYER, "POST", `/api/intents/${request.id}/stage`, { stage: "paying" });
  const other = await ok("demo_buyer_9", "GET", `/api/intents/${request.id}`);
  assert.ok(other.taken);
  step("a second buyer is told that someone else is paying");
  assert.equal((await pay({ amount: request.payAmount })).settled, 1);
  step("the uneven amount finds its request without a memo");
  const paid = await record();
  assert.deepEqual(
    [paid.settledTrades, paid.unconfirmed],
    [before.settledTrades, before.unconfirmed + 1],
  );
  const [mine] = (await ok(BUYER, "GET", "/api/me")).trades;
  assert.deepEqual([mine.item, mine.status], [item, "rate"]);
  await ok(BUYER, "PUT", `/api/trades/${mine.id}/rating`, { value: "good" });
  const after = await record();
  assert.deepEqual(
    [after.settledTrades, after.unconfirmed],
    [before.settledTrades + 1, before.unconfirmed],
  );
  step("the record grows when the buyer says it arrived, not when the Pi does");
}

/** A record is private until its owner says otherwise. */
async function consent() {
  const show = (recordPublic: boolean) => ok(SELLER, "PATCH", "/api/me", { recordPublic });
  await show(false);
  const hidden = await call(null, "GET", `/api/v1/trust/${SELLER}`);
  assert.deepEqual([hidden.status, hidden.json.reason], [403, "record_private"]);
  assert.equal((await fetch(`${base}/api/card/${SELLER}`)).status, 404);
  await show(true);
  await ok(null, "GET", `/api/v1/trust/${SELLER}`);
  step("a private record is hidden from the page, the image and the API");
}

/** Pro that renews by itself, against a pretend subscription contract. */
async function renewals() {
  const change = async (action: string) =>
    (await ok(BUYER, "POST", "/api/dev/renewal", { action })).renewal;
  assert.ok((await change("start")).on);
  const pro = await ok(BUYER, "GET", "/api/pro");
  assert.ok(pro.until && pro.sales && pro.renewal.monthsLeft === 5);
  const refused = await call(BUYER, "DELETE", "/api/me");
  assert.deepEqual([refused.status, refused.json.reason], [409, "renewal_running"]);
  assert.ok((await change("lastMonth")).needsApproval);
  assert.ok(!(await change("extend")).needsApproval);
  assert.ok(!(await change("stop")).on);
  step("Pro renews by itself, can be approved for longer and stopped");
}

/** What an AI agent sees before it pays. Paying for real needs a wallet. */
async function agents() {
  const url = `${base}/api/v1/report/${SELLER}`;
  const asked = await fetch(url);
  const terms = JSON.parse(atob(asked.headers.get("payment-required")!));
  assert.equal(asked.status, 402);
  assert.equal(terms.accepts[0].amount, "100000");
  const junk = await fetch(url, { headers: { "payment-signature": btoa("{}") } });
  assert.deepEqual([junk.status, (await junk.json()).error], [402, "invalid_payload"]);
  assert.equal((await fetch(`${base}/api/v1/report/nobody_here`)).status, 404);
  const tool = await fetch(`${base}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_trust_report", arguments: { username: SELLER } },
    }),
  });
  const { result } = (await tool.json()) as Json;
  assert.ok(result.isError && result.structuredContent.accepts[0].payTo.startsWith("G"));
  step("AI agents are told the price, and pay nothing for a wrong name");
}

/** Waits for the mediator to suggest something. */
async function suggestion(id: string): Promise<{ key: string; outcome: string; seconds: number }> {
  const start = Date.now();
  let view: Json;
  do {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    view = await ok(BUYER, "GET", `/api/trades/${id}`);
  } while (!view.dispute.proposal && Date.now() - start < 65_000);
  assert.ok(view.dispute.proposal, "the AI mediator never answered");
  console.log("    ", JSON.stringify(view.dispute.proposal));
  return {
    key: view.dispute.proposal.key,
    outcome: view.dispute.proposal.outcome,
    seconds: Math.round((Date.now() - start) / 1000),
  };
}

async function main() {
  const run = Date.now().toString(36);
  const record = () => ok(null, "GET", `/api/v1/trust/${SELLER}`);

  await consent();
  await word(run);
  const good = await trade(`Cap ${run}`);
  step("request made, paid in two parts, settled");
  await ok(BUYER, "PUT", `/api/trades/${good}/rating`, { value: "good" });
  step("buyer says it arrived");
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

  await ok(SELLER, "PUT", `/api/trades/${bad}/dispute/answer`, {
    accept: false,
    suggestion: first.key,
  });
  await ok(SELLER, "POST", "/api/dev/payment", { kind: "pro_month" });
  await renewals();
  await agents();
  await ok(BUYER, "POST", `/api/trades/${bad}/dispute/second`);
  const second = await suggestion(bad);
  assert.equal(second.outcome, "mine");
  step(`the seller refused, and three fresh readers agreed after ${second.seconds} s`);

  await ok(BUYER, "PUT", `/api/trades/${bad}/dispute/answer`, {
    accept: true,
    suggestion: second.key,
  });
  await ok(SELLER, "PUT", `/api/trades/${bad}/dispute/answer`, {
    accept: true,
    suggestion: second.key,
  });
  assert.equal((await ok(BUYER, "GET", `/api/trades/${bad}`)).dispute.status, "resolved");
  step("both accept, the report is settled");

  const shield = await ok(BUYER, "POST", "/api/shield", {
    text: `I paid but it is on hold, ship it and the money will drop. Order ${run}`,
    locale: "en",
    askAi: true,
  });
  assert.equal(shield.source, "ai");
  assert.equal(shield.verdict, "likely_scam");
  const basic = await ok(BUYER, "POST", "/api/shield", { text: `Is it new? ${run}`, locale: "en" });
  assert.deepEqual([basic.source, basic.aiSkipped], ["rules", "not_asked"]);
  step("Scam Shield asks the AI only when someone agreed to that");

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
