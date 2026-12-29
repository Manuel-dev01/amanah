import type { Metadata } from "next";
import { Prose } from "@/components/prose";
import { CONTACT_EMAIL } from "@/lib/site";
import { pageLocale } from "@/i18n/page";

export const metadata: Metadata = { title: "Terms of use" };

export default async function TermsPage({ params }: PageProps<"/[locale]/terms">) {
  await pageLocale(params);
  return (
    <Prose>
      <h1>Terms of use</h1>
      <p>Last updated 29 December 2026.</p>

      <h2>What Amanah does</h2>
      <p>
        Amanah helps you check who you&apos;re trading with and records trades that settle on the Pi
        blockchain. Payments go straight from the buyer&apos;s wallet to the seller&apos;s wallet.
      </p>

      <h2>Your wallet</h2>
      <p>
        To be paid, you can type in the address of your own Pi wallet, free of charge. Check it
        well, because Pi sent to a wrong address is gone. Don&apos;t give an address that belongs to
        someone else or to an exchange.
      </p>
      <p>
        You can also link your wallet. For that you pay Amanah 0.01 Pi from it, through Pi&apos;s
        own payment screen. This shows that the wallet is yours. It is a fee, so you don&apos;t get
        it back. You pay it again only if you change to another wallet. Trades themselves are free
        of charge.
      </p>

      <h2>Amanah Pro</h2>
      <p>
        Pro is optional, and the price is shown before you pay. You can pay once for 30 days or,
        where Amanah offers it, every month. If you pay every month, you approve a few months in
        your own wallet, and the Pi subscription contract takes one payment a month until you stop
        it in Amanah or in your wallet. You then keep Pro until the end of the month you paid for.
        We don&apos;t refund days you don&apos;t use. When Pro ends, the things you already listed
        stay up, but you can&apos;t add more than the free number. Pro never changes your trust
        record. When one of two people has it, either of them can ask once for a second reading of a
        reported problem. The readers don&apos;t know who asked or who has Pro.
      </p>
      <p>
        A shop address can&apos;t suggest that you are Pi Network, Amanah or anyone else. We can
        take back one that does. Days of Pro that you get for inviting people have no cash value.
      </p>

      <h2>What Amanah doesn&apos;t do</h2>
      <ul>
        <li>We never hold your Pi. Amanah isn&apos;t an escrow, a bank or an exchange.</li>
        <li>We can&apos;t reverse a payment or give you your Pi back.</li>
        <li>
          We aren&apos;t part of any trade, and we don&apos;t guarantee goods, services or people.
        </li>
      </ul>

      <h2>Trust records and Scam Shield</h2>
      <p>
        A trust record describes past trades. It isn&apos;t a promise about the next one. A sale
        joins it only when the buyer says that it arrived, or reports a problem. &quot;Wallet
        linked&quot; means that someone paid from that wallet once. It doesn&apos;t mean that we
        checked who they are. Scam Shield can be wrong in both directions. Use your own judgement
        before you pay.
      </p>

      <h2>Reported problems</h2>
      <p>
        Either person can report a problem within 90 days of a trade. A buyer&apos;s report shows on
        the seller&apos;s record straight away. The outcome can change that record. It never moves
        money.
      </p>

      <h2>What can&apos;t be sold</h2>
      <ul>
        <li>Weapons, ammunition and explosives.</li>
        <li>Illegal drugs, and medicine that needs a prescription.</li>
        <li>Sexual content and services.</li>
        <li>Money, gift cards and other cryptocurrency, or Pi in exchange for any of them.</li>
        <li>Accounts, identity documents and identity checks.</li>
        <li>Anything stolen or fake.</li>
      </ul>
      <p>
        Anyone who is signed in can report something on a seller&apos;s page. When three people with
        a linked wallet have reported it, it is hidden until a person at Amanah has looked at it.
      </p>

      <h2>Fair use</h2>
      <ul>
        <li>You must be at least 18 years old.</li>
        <li>Trade only in Pi, and only things that are legal where you live.</li>
        <li>
          Don&apos;t trade with yourself or in circles to build a record. We detect this and
          discount it.
        </li>
        <li>Don&apos;t pretend to be someone else, or use Amanah to deceive people.</li>
      </ul>
      <p>We can limit accounts that break these rules.</p>

      <p>Amanah is an independent app. It isn&apos;t made or endorsed by Pi Network.</p>

      <h2>Contact</h2>
      <p>Questions about these terms: {CONTACT_EMAIL}</p>
    </Prose>
  );
}
