import type { Metadata } from "next";
import { Prose } from "@/components/prose";
import { pageLocale } from "@/i18n/page";
import { hostUrl, siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Trust API for developers" };

export default async function DevelopersPage({ params }: PageProps<"/[locale]/developers">) {
  await pageLocale(params);
  const base = hostUrl();
  return (
    <Prose>
      <h1>Trust API for developers</h1>
      <p>
        Check a Pi seller&apos;s record from your own app or AI agent before anyone pays. Records
        come only from settled on-chain trades between verified people.
      </p>

      <h2>Get a trust record</h2>
      <pre tabIndex={0}>
        <code>{`GET ${base}/api/v1/trust/{username}

{
  "username": "amina_stores",
  "verified": true,
  "independentCounterparties": 23,
  "settledTrades": 28,
  "problems": 0,
  "score": 86.1,
  "explanation": "28 trades with 23 different verified Pioneers in 6 cities over 41 days.",
  "network": "mainnet",
  "url": "${siteUrl()}/u/amina_stores"
}`}</code>
      </pre>
      <p>
        No key needed. Limit: 60 requests a minute. <code>independentCounterparties</code> is the
        number that is hardest to fake, so show that one first. When <code>network</code> is{" "}
        <code>testnet</code>, the record comes from Test Pi and proves nothing about anyone. Someone
        with no trades is unknown, not untrustworthy.
      </p>

      <h2>Create a payment request</h2>
      <pre tabIndex={0}>
        <code>{`POST ${base}/api/v1/intents
Authorization: Bearer amn_...

{ "seller": "amina_stores", "amount": "12.5", "item": "Brown shoes" }`}</code>
      </pre>
      <p>
        Returns a <code>pay_url</code> to open in Pi Browser. This moves no money: a person approves
        the payment in their own wallet.
      </p>

      <h2>MCP server for AI agents</h2>
      <pre tabIndex={0}>
        <code>{`${base}/api/mcp`}</code>
      </pre>
      <ul>
        <li>
          <code>get_trust</code>: a seller&apos;s record
        </li>
        <li>
          <code>create_payment_intent</code>: needs an API key
        </li>
        <li>
          <code>get_intent_status</code>: open, paid, expired or cancelled
        </li>
      </ul>

      <h2>Errors</h2>
      <p>
        Errors are JSON with a stable <code>reason</code>, such as <code>user_not_found</code> or{" "}
        <code>rate_limited</code>.
      </p>
    </Prose>
  );
}
