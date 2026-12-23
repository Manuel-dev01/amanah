import type { Metadata } from "next";
import { Prose } from "@/components/prose";
import { pageLocale } from "@/i18n/page";

export const metadata: Metadata = { title: "Privacy policy" };

export default async function PrivacyPage({ params }: PageProps<"/[locale]/privacy">) {
  await pageLocale(params);
  return (
    <Prose>
      <h1>Privacy policy</h1>
      <p>Draft, last updated 23 December 2026. It applies once Amanah launches.</p>

      <h2>What we collect</h2>
      <ul>
        <li>Your Pi username, and an ID for you that Pi creates only for this app.</li>
        <li>Your Pi wallet address, so payments can be matched to you.</li>
        <li>Whether Pi says you have a verified Mainnet wallet. It gives you the badge.</li>
        <li>Your language, and your city if you choose to add it.</li>
        <li>
          Your trades made through Amanah: the amount, the item text, the time and the other person.
        </li>
        <li>Listings you publish, and ratings and dispute statements you write.</li>
      </ul>
      <p>
        We don&apos;t ask for your real name, phone number, email or identity documents. We never
        ask for your wallet passphrase.
      </p>

      <h2>What other people can see</h2>
      <p>
        Your trust page is public. It shows your username, whether you&apos;re verified, when you
        joined, and totals such as how many different verified people have paid you. It doesn&apos;t
        list your trades or who you traded with. Someone paying you sees your wallet address, and
        everything on the Pi blockchain is public by design.
      </p>

      <h2>AI features</h2>
      <p>
        Scam Shield, the listing helper and dispute suggestions use an AI model from Anthropic. When
        you use one, the text and pictures you give it are sent to Anthropic, which may keep them
        for up to 30 days for safety and legal reasons. If you paste something that looks like a
        wallet passphrase, we remove it before anything is sent.
      </p>
      <p>
        Amanah doesn&apos;t save what you check with Scam Shield. We keep a fingerprint that
        can&apos;t be turned back into the content, plus the result. Listings and dispute statements
        are saved, because other people need to see them or act on them.
      </p>

      <h2>Who processes your data</h2>
      <p>
        Pi Network (sign-in, payments and notifications), our hosting and database providers, and
        Anthropic (AI features). We don&apos;t sell data or use it for advertising.
      </p>

      <h2>Deleting your data</h2>
      <p>
        Use &quot;Delete my data&quot; in Settings. Your username, wallet address, city, listings
        and dispute statements are removed straight away. Trades stay without your name, so other
        people&apos;s records remain correct. Nobody can remove a payment from the Pi blockchain.
      </p>
    </Prose>
  );
}
