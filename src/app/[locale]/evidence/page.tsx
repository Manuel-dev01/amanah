import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Prose } from "@/components/prose";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page";
import { getDb } from "@/lib/db";
import { gatherEvidence } from "@/lib/evidence";
import { network, PI_NETWORK } from "@/lib/pi/network";
import { hostUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "What has really run",
  description: "Each technical claim Amanah makes, how often it has run here, and how to check it.",
};
/** The numbers are read when the page is opened. */
export const dynamic = "force-dynamic";

const day = (date: Date | null) =>
  date?.toLocaleDateString("en", { dateStyle: "long", timeZone: "UTC" });
const times = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Claim({
  title,
  ran,
  children,
}: {
  title: string;
  ran: string | null;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <h2>{title}</h2>
      <p className="font-bold">{ran ?? "Not run yet on this site."}</p>
      {children}
    </section>
  );
}

/** Plain facts for judges and developers. English, like the other pages for them. */
export default async function EvidencePage({ params }: PageProps<"/[locale]/evidence">) {
  await pageLocale(params);
  const facts = await gatherEvidence(await getDb());
  const { anchor, report } = facts;
  const base = hostUrl();
  const pi = network.horizonUrl;
  return (
    <Prose>
      <h1>What has really run</h1>
      <p>
        Every technical claim we make, how often it has happened on this site (
        {PI_NETWORK === "testnet" ? "Pi Testnet, with Test Pi" : "Pi Mainnet"}), and how to check it
        without trusting us. The numbers are read from our database as you open this page. Where
        something hasn&apos;t run yet, it says so.
      </p>

      <Claim
        title="Payments are found on Pi's blockchain"
        ran={
          facts.paid > 0
            ? `${times(facts.paid, "payment")} between two people, the last on ${day(facts.lastPaid)}.`
            : null
        }
      >
        <p>
          The buyer pays the seller straight from Pi Wallet. Amanah never holds the Pi and only
          reads Pi&apos;s public server, <code>{pi}</code>. Some of these payments are our own team
          testing.
        </p>
      </Claim>

      <Claim
        title="A record grows only when the buyer says it arrived"
        ran={facts.answered > 0 ? `${times(facts.answered, "answer")} so far.` : null}
      >
        <p>
          Try it without a wallet in <Link href="/examples/try">a pretend trade</Link>, and see what
          happens to <Link href="/examples/circle">friends who fake sales</Link>. Both use the same
          engine as real records.
        </p>
      </Claim>

      <Claim
        title="Anyone can count a record again"
        ran={facts.checkable > 0 ? `${times(facts.checkable, "record")} can be checked now.` : null}
      >
        <p>
          On a public record whose owner allows it, &quot;Check it yourself&quot; makes your phone
          count the buyers, pick up to five sales at random and ask Pi&apos;s server for the
          payments. The list is at <code>{`${base}/api/v1/sales/{username}`}</code>. It proves that
          payments happened, and only for buyers who agreed. It can&apos;t prove that goods arrived.
        </p>
      </Claim>

      <Claim
        title="A seller can give the Pi back, and the record shows it"
        ran={facts.givenBack > 0 ? `${times(facts.givenBack, "time")} so far.` : null}
      >
        <p>
          The seller sends it from their own wallet. We look for that payment on the blockchain. The
          problem stays on the record.
        </p>
      </Claim>

      <Claim
        title="Linking a wallet through Pi's payment system"
        ran={facts.linked > 0 ? `${times(facts.linked, "person", "people")} linked one.` : null}
      >
        <p>
          A person pays 0.01 Pi with Pi&apos;s own payment window, which shows that the wallet is
          theirs.
          {network.appWallet && (
            <>
              {" "}
              These payments are public at{" "}
              <code className="break-all">{`${pi}/accounts/${network.appWallet}/payments`}</code>
            </>
          )}
        </p>
      </Claim>

      {facts.contracts && (
        <>
          <Claim
            title="A fingerprint of all records in our own contract"
            ran={anchor && `Fingerprint number ${anchor.number}, saved on ${day(anchor.at)}.`}
          >
            <p>
              The contract keeps one hash for all public records, so a record can&apos;t be changed
              afterwards without anyone noticing. Pi runs contracts only on Testnet today.
            </p>
            {anchor && (
              <p className="break-all">
                Contract <code>{anchor.contract}</code>, transaction <code>{anchor.tx}</code>
              </p>
            )}
          </Claim>
          <Claim
            title="AI agents pay for a full report by themselves (x402)"
            ran={report && `Last paid on ${day(report.at)}.`}
          >
            <p>
              An agent pays 0.01 Test Pi for one answer, with no account and no key. See{" "}
              <Link href="/developers">the developer page</Link>.
            </p>
            {report && (
              <p className="break-all">
                Transaction <code>{report.tx}</code>
              </p>
            )}
          </Claim>
          <Claim
            title="Pro that renews by itself, through Pi's subscription contract"
            ran={facts.renewing > 0 ? `${times(facts.renewing, "plan")} running.` : null}
          >
            <p>The person approves a few months in their own wallet and can stop at any time.</p>
          </Claim>
        </>
      )}
      <p>
        To look a transaction up yourself, open <code>{`${pi}/transactions/{transaction}`}</code> in
        any browser.
      </p>
    </Prose>
  );
}
