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
        <li>Your language, and your city if you choose to add it.</li>
        <li>
          Your trades made through Amanah: the amount, the item text, the time and the other person.
        </li>
        <li>Ratings and dispute statements you write.</li>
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

      <h2>Scam Shield</h2>
      <p>
        Known tricks are checked by simple rules. For a fuller check, the text and screenshots you
        submit are sent to Anthropic, the company that provides the AI model, which may keep them
        for a limited time under its own terms. Amanah doesn&apos;t save them. We keep a fingerprint
        of the content that can&apos;t be turned back into it, plus the result. If you paste
        something that looks like a wallet passphrase, we remove it before anything is sent.
      </p>

      <h2>Who processes your data</h2>
      <p>
        Pi Network (sign-in, payments and notifications), our hosting and database providers, and
        Anthropic (Scam Shield). We don&apos;t sell data or use it for advertising.
      </p>

      <h2>Deleting your data</h2>
      <p>
        You can ask us to delete your account. Your username, wallet address and city are removed.
        Trades stay without your name, so other people&apos;s records remain correct. Nobody can
        remove a payment from the Pi blockchain.
      </p>
    </Prose>
  );
}
