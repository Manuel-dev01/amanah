import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { ApiError, handle } from "@/lib/api/errors";
import { requireApiKey } from "@/lib/api/keys";
import {
  createIntentSchema,
  createPublicIntent,
  getPublicIntent,
  getReport,
  getTrust,
  usernameSchema,
} from "@/lib/api/public";
import { clientIp, enforceLimit } from "@/lib/api/rate-limit";
import { getDb } from "@/lib/db";
import { hostUrl } from "@/lib/site";
import { PaymentRefused, takePayment } from "@/lib/x402/pay";
import { paymentRequired, requirements } from "@/lib/x402/terms";

/** Where x402 puts a payment and its receipt in MCP messages. */
const PAYMENT = "x402/payment";
const RECEIPT = "x402/payment-response";

async function toolResult(work: () => Promise<unknown>) {
  try {
    return { content: [{ type: "text" as const, text: JSON.stringify(await work()) }] };
  } catch (error) {
    if (!(error instanceof ApiError)) console.error("[mcp] tool failed", error);
    const reason = error instanceof ApiError ? error.reason : "internal";
    return { isError: true, content: [{ type: "text" as const, text: `Error: ${reason}` }] };
  }
}

function buildServer(request: Request): McpServer {
  const server = new McpServer({ name: "amanah", version: "1.0.0" });

  server.registerTool(
    "get_trust",
    {
      title: "Check a Pi seller",
      description:
        "Get a Pi Network user's trust record before paying them. Built only from on-chain " +
        "sales whose buyer said how it went. independentCounterparties counts different " +
        "buyers who paid from their own wallet and say it arrived, and is hardest to fake. A user with " +
        "no record is unknown, not untrustworthy. Records are private until their owner " +
        "makes them public.",
      inputSchema: { username: usernameSchema },
      annotations: { readOnlyHint: true },
    },
    ({ username }) => toolResult(async () => getTrust(await getDb(), username)),
  );

  // Only where agents can pay: a tool that always fails wastes their time.
  const price = requirements();
  if (price)
    server.registerTool(
      "get_trust_report",
      {
        title: "Check a Pi seller in depth",
        description:
          `The long version of get_trust, for 0.01 ${price.extra.name} paid with x402: signals to act ` +
          "on, the last 12 months and, once one is saved on the Pi blockchain, a proof that the " +
          "record wasn't changed. Call it once without a payment " +
          `to get the terms, then again with the signed payment in _meta["${PAYMENT}"].`,
        inputSchema: { username: usernameSchema },
        annotations: { readOnlyHint: false, destructiveHint: false },
      },
      async ({ username: given }, { _meta }) => {
        const username = given.toLowerCase();
        const ask = (reason: string) => {
          const terms = paymentRequired(`${hostUrl()}/api/v1/report/${username}`, reason);
          if (!terms) throw new ApiError("not_configured", "agent_payments_closed");
          return {
            isError: true,
            structuredContent: { ...terms },
            content: [{ type: "text" as const, text: JSON.stringify(terms) }],
          };
        };
        try {
          const db = await getDb();
          const report = await getReport(db, username);
          const payment = _meta?.[PAYMENT];
          if (!payment) return ask("payment_required");
          const receipt = await takePayment(db, payment, `report:${username}`);
          return {
            content: [{ type: "text" as const, text: JSON.stringify(report) }],
            _meta: { [RECEIPT]: receipt },
          };
        } catch (error) {
          if (error instanceof PaymentRefused) return ask(error.reason);
          return toolResult(() => Promise.reject(error));
        }
      },
    );

  server.registerTool(
    "create_payment_intent",
    {
      title: "Create a payment request",
      description:
        "Create a request to pay a seller in Pi. Moves no money: a person must open pay_url " +
        "in Pi Browser and approve the payment in their own wallet. Needs an API key, sent " +
        "as an Authorization: Bearer header.",
      inputSchema: createIntentSchema.shape,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (input) =>
      toolResult(async () => {
        const db = await getDb();
        const key = await requireApiKey(db, request);
        await enforceLimit(`v1-intent:${key.id}`, 60, 60);
        return createPublicIntent(db, input);
      }),
  );

  server.registerTool(
    "get_intent_status",
    {
      title: "Check a payment request",
      description: "See whether a payment request is open, paid, expired or cancelled.",
      inputSchema: { id: z.string().describe("The id returned by create_payment_intent") },
      annotations: { readOnlyHint: true },
    },
    ({ id }) => toolResult(async () => getPublicIntent(await getDb(), id)),
  );
  return server;
}

/** Stateless: every request gets its own server, which suits serverless. */
export const POST = handle(async (request: Request) => {
  await enforceLimit(`mcp:${clientIp(request)}`, 120, 60);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await buildServer(request).connect(transport);
  return transport.handleRequest(request);
});

const methodNotAllowed = () => new Response(null, { status: 405, headers: { allow: "POST" } });
export { methodNotAllowed as GET, methodNotAllowed as DELETE };
