import type { Metadata } from "next";
import { Prose } from "@/components/prose";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page";
import { PI_NETWORK } from "@/lib/pi/network";
import { hostUrl, siteUrl } from "@/lib/site";
import { MAX_SECONDS, requirements } from "@/lib/x402/terms";

export const metadata: Metadata = { title: "Trust API for developers" };

export default async function DevelopersPage({ params }: PageProps<"/[locale]/developers">) {
  await pageLocale(params);
  const base = hostUrl();
  const terms = requirements();
  return (
    <Prose>
      <h1>Trust API for developers</h1>
      <p>
        Check a Pi seller&apos;s record from your own app or AI agent before anyone pays. Records
        come only from on-chain sales whose buyer said how it went, and only from people who made
        their record public.
      </p>

      <h2>Get a trust record</h2>
      <pre tabIndex={0}>
        <code>{`GET ${base}/api/v1/trust/{username}

{
  "username": "amina_stores",
  "walletLinked": true,
  "canBePaid": true,
  "memberSince": "2026-11-14T09:12:00.000Z",
  "city": "Lagos",
  "independentCounterparties": 23,
  "unlinkedCounterparties": 2,
  "settledTrades": 30,
  "unconfirmed": 1,
  "unanswered": 0,
  "cities": 6,
  "daysActive": 41,
  "problems": 0,
  "problemsGivenBack": 0,
  "smallSales": 0,
  "returnedSales": 1,
  "sizes": {
    "usual": { "from": 10, "to": 50 },
    "largest": { "from": 100, "to": 500 }
  },
  "latestProblem": null,
  "praise": { "quick": 12, "described": 9 },
  "checkable": true,
  "earlierProblems": 0,
  "score": 86.1,
  "explanation": "30 sales confirmed by their buyers: 23 different buyers paying from their own wallet in 6 cities over 41 days. 2 more buyers say it arrived, but not whose wallet paid.",
  "network": "${PI_NETWORK}",
  "url": "${siteUrl()}/u/amina_stores"
}`}</code>
      </pre>
      <p>
        No key needed. Limit: 60 requests a minute. <code>independentCounterparties</code> counts
        different buyers who paid from their own wallet and say it arrived. It is the hardest to
        fake, so show that one first. <code>unconfirmed</code> sales are paid, but the buyer
        hasn&apos;t said anything yet, and <code>unanswered</code> those of them older than 30 days.{" "}
        <code>earlierProblems</code> counts buyers who reported a problem on a record that the same
        person deleted. <code>praise</code> counts different buyers for each fixed phrase they can
        pick.{" "}
        {PI_NETWORK === "testnet" && (
          <>
            When <code>network</code> is <code>testnet</code>, the record comes from Test Pi and
            proves nothing about anyone.{" "}
          </>
        )}
        Someone with no trades is unknown, not untrustworthy. <code>canBePaid</code> is false until
        the person adds a wallet. Someone who keeps their record private gives{" "}
        <code>record_private</code>. <code>problems</code> counts different buyers who reported one,
        and <code>problemsGivenBack</code> those of them whose Pi the seller sent back, as the
        blockchain shows. Two kinds of sale never add a buyer: <code>smallSales</code>, under 0.1
        Pi, and <code>returnedSales</code>, where the blockchain shows about the same Pi going from
        the seller&apos;s wallet to the buyer&apos;s within 30 days. <code>sizes</code> gives ranges
        in Pi, never exact sums, and is null until three buyers count. After a reported problem,{" "}
        <code>latestProblem</code> has <code>at</code>, <code>reason</code>, <code>state</code> and{" "}
        <code>givenBack</code>.
      </p>

      <h2>Count a record again</h2>
      <pre tabIndex={0}>
        <code>{`GET ${base}/api/v1/sales/{username}
GET ${base}/api/v1/sales/{username}?open={key},{key}`}</code>
      </pre>
      <p>
        For sellers who allow it (<code>checkable</code> is true). The first answer lists every sale
        that its buyer spoke for: a <code>key</code>, the month, <code>said</code>, whether it{" "}
        <code>counts</code>, and a <code>buyer</code> code that works only within this record.
        Different codes among the sales that count make <code>independentCounterparties</code>.{" "}
        <code>sealed</code> is a hash of the payment, for buyers who let others check it. Pick up to
        five keys <em>after</em> you have the list, open them, compare the hashes, and look the
        payments up at Pi. The page at <code>/u/{"{username}"}</code> does this on the reader&apos;s
        own phone.
      </p>

      {terms && (
        <>
          <h2>Get the full report, for AI agents</h2>
          <pre tabIndex={0}>
            <code>{`GET ${base}/api/v1/report/{username}

402 Payment Required
PAYMENT-REQUIRED: eyJ4NDAyVmVyc2lvbiI6Miwi...

{
  "x402Version": 2,
  "accepts": [{
    "scheme": "exact",
    "network": "${terms.network}",
    "asset": "${terms.asset}",
    "amount": "${terms.amount}",
    "payTo": "${terms.payTo}",
    ...
  }]
}`}</code>
          </pre>
          <p>
            Your agent pays 0.01 {String(terms.extra.name)} for one report, with no account and no
            key. This is <b>x402</b>, version 2: sign a <code>transfer</code> of exactly that amount
            on Pi&apos;s own token contract, valid for at most {MAX_SECONDS} seconds, and send the
            request again with the payment in a <code>PAYMENT-SIGNATURE</code> header. We put it on
            the blockchain and answer with the report. The agent pays the network fee too, about
            0.012 Pi. If the answer gets lost, the same payment works again for an hour.
          </p>
          <p>
            The report has the trust record, the last 12 months, a proof to check it with, and{" "}
            <code>signals</code>: <code>well_known</code>, <code>no_record</code>,{" "}
            <code>wallet_not_linked</code>, <code>new_here</code>, <code>few_buyers</code>,{" "}
            <code>recent_problem</code>, <code>unanswered_problem</code> and{" "}
            <code>quiet_lately</code>. You pay nothing for a name that doesn&apos;t exist.
          </p>

          <h2>Check a record against the blockchain</h2>
          <pre tabIndex={0}>
            <code>{`GET ${base}/api/v1/proof/{username}

{
  "record": "{\\"v\\":2,\\"network\\":\\"testnet\\",...}",
  "salt": "9f2c...",
  "path": ["41d0...", "c77a..."],
  "root": "5be1...",
  "contract": "C...",
  "number": 12
}`}</code>
          </pre>
          <p>
            Free. We regularly save one fingerprint of all records in a smart contract that nobody
            can change afterwards. Start with SHA-256 of a zero byte, the salt and the record text.
            For each step of <code>path</code>, take SHA-256 of a one byte and both hashes, the
            smaller one first. The result must equal the <code>root</code> that the contract returns
            for <code>get(number)</code>. The contract&apos;s <code>verify</code> does it for you.
          </p>
        </>
      )}

      <h2>Create a payment request</h2>
      <pre tabIndex={0}>
        <code>{`POST ${base}/api/v1/intents
Authorization: Bearer amn_...

{ "seller": "amina_stores", "amount": "12.5", "item": "Brown shoes" }`}</code>
      </pre>
      <p>
        Returns a <code>pay_url</code> to open in Pi Browser, and a <code>pay_amount</code> for
        paying by hand: a little more than you asked, so the payment can be recognised without a
        memo. This moves no money: a person approves the payment in their own wallet. Amounts are
        text, with up to 7 decimals. A request can be paid for an hour, and a seller can have 50
        open at once from the API. We give out API keys by hand for now.
      </p>

      <h2>MCP server for AI agents</h2>
      <pre tabIndex={0}>
        <code>{`${base}/api/mcp`}</code>
      </pre>
      <ul>
        <li>
          <code>get_trust</code>: a seller&apos;s record
        </li>
        {terms && (
          <li>
            <code>get_trust_report</code>: the full report, paid with x402 in{" "}
            <code>_meta[&quot;x402/payment&quot;]</code>
          </li>
        )}
        <li>
          <code>create_payment_intent</code>: needs an API key
        </li>
        <li>
          <code>get_intent_status</code>: open, paid, expired or cancelled
        </li>
      </ul>

      <h2>Errors</h2>
      <p>
        Errors are JSON with a stable <code>reason</code>, such as <code>user_not_found</code>,{" "}
        <code>record_private</code> or <code>rate_limited</code>.
      </p>
      <p>
        <Link href="/evidence">What has really run on this site, and how to check it</Link>
      </p>
    </Prose>
  );
}
