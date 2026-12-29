import type { Metadata } from "next";
import { Prose } from "@/components/prose";
import { CONTACT_EMAIL } from "@/lib/site";
import { pageLocale } from "@/i18n/page";

export const metadata: Metadata = { title: "Privacy policy" };

export default async function PrivacyPage({ params }: PageProps<"/[locale]/privacy">) {
  await pageLocale(params);
  return (
    <Prose>
      <h1>Privacy policy</h1>
      <p>Last updated 29 December 2026.</p>

      <h2>What we collect</h2>
      <ul>
        <li>
          Your Pi username, and an ID for you that Pi creates only for this app. From that ID we
          make a code that stays after you delete your data, so one person can&apos;t come back and
          count as a new buyer. It doesn&apos;t contain your name. If you take back Amanah&apos;s
          permission in Pi and return, Pi gives you a new ID. We then keep a code of the wallet you
          had linked, until you link it again.
        </li>
        <li>
          Your Pi wallet address, if you give us one. You type it in so that buyers can pay you, or
          you pay us 0.01 Pi from it, which shows that it&apos;s yours. If you tell us which wallet
          you paid from, we use it to find that payment. We also keep the IDs of payments you make
          to Amanah, and when Pro that renews by itself is paid next.
        </li>
        <li>
          The days on which you opened Amanah while signed in, so we know whether people come back.
          Not what you did.
        </li>
        <li>Your language, and your city if you choose to add it.</li>
        <li>
          Your trades made through Amanah: the amount, the item text, the time, the wallets and the
          other person. For each one we look on the public Pi blockchain whether the Pi went back to
          the buyer, and keep the answer. If a seller gives Pi back after a problem, we also keep
          that payment, and whether you said the wallet is yours.
        </li>
        <li>
          Listings you publish, whether you said that something arrived, the short phrases you
          picked about a sale, and reports you make about a trade or a listing.
        </li>
        <li>
          Who brought you to Amanah, if you joined through someone&apos;s invite, shop page or
          payment request. They see how many people joined, not who.
        </li>
        <li>Which notifications you want, and the shop address you choose with Pro.</li>
        <li>
          How paying with Pi Wallet went: whether it worked, the error if it didn&apos;t, and
          whether the phone was an Android or an iPhone. This isn&apos;t saved with your name,
          wallet or payment.
        </li>
      </ul>
      <p>
        We don&apos;t ask for your real name, phone number, email or identity documents. We never
        ask for your wallet passphrase.
      </p>

      <h2>What other people can see</h2>
      <p>
        Your record is private until you make it public, when you share it or in Settings. Until
        then only people who open one of your payment requests see it. Once it&apos;s public, anyone
        can see your username, whether your wallet is linked, your city if you added one, when you
        joined, what you sell, roughly how big your sales are (a range such as 10 to 50 Pi, never
        exact sums), and totals such as how many different buyers said that something arrived or
        picked a phrase like &quot;Came quickly&quot;. You can switch it off again. If a buyer
        reports a problem, it shows the date, the kind of problem and where it stands, but not who
        reported it or what they wrote. It doesn&apos;t list your trades or who you traded with,
        unless you allow the check described next. If the seller gave the Pi back after a problem,
        the record says so. Apps and AI agents can get the same facts about a public record, and how
        many trades, buyers and problems there were in each month.
      </p>
      <p>
        <b>Letting people check your record</b> is off until you switch it on. Then anyone can get a
        list of your sales with the month, whether it arrived and whether it counts, and a code for
        each buyer that means nothing outside your record. It has no names, dates or amounts.
      </p>
      <p>
        <b>As a buyer</b>, you can let others check one payment you made to such a seller. That is
        off too until you tick it. Then anyone who checks the record can be shown that payment on
        the Pi blockchain: your wallet address, the seller&apos;s, the amount and the time. It
        doesn&apos;t show your name, but if your own record is public and your wallet is linked,
        someone can find your record with that address. Problems you report are never shown this
        way. You can untick it, but people who already looked have seen it.
      </p>
      <p>
        We can save one fingerprint of all public records together on the Pi blockchain, so anyone
        can check that we didn&apos;t change one afterwards. A record that can be checked this way
        says so on its page. The fingerprint contains no names, and nobody can turn it back into a
        record.
      </p>
      <p>
        When someone opens your payment code, you see their username and whether they are reading or
        paying. Someone paying you sees your wallet address. If one of you reports a problem, you
        both see what the other wrote. Everything on the Pi blockchain is public by design.
      </p>

      <h2>AI features</h2>
      <p>
        Scam Shield checks for known tricks without AI. Only if you then tap the button that asks
        the AI is your message sent anywhere. That button, the listing helper and suggestions on
        reported problems use an AI model from DeepSeek, a company in China. When you use one, the
        text and pictures you give it are sent to DeepSeek and processed there. DeepSeek may keep
        them and use them to improve its models. In Scam Shield and in reported problems we first
        hide the phone numbers, email addresses and street addresses we recognise, and anything that
        looks like a wallet passphrase. We can miss some. Names stay in, and we can&apos;t hide
        anything inside a picture, so cover what is private yourself.
      </p>
      <p>
        You can also look up a Pi name or a wallet address there. We don&apos;t save who you looked
        up. If your record is public, someone who has your linked wallet address can find your
        record with it.
      </p>
      <p>
        Amanah doesn&apos;t save what you check with Scam Shield. We keep a fingerprint that
        can&apos;t be turned back into the content, plus the result and the kinds of tricks we
        found. The AI&apos;s reasons and advice are kept for about a week, so the same message gets
        the same answer, and are then erased. We publish weekly totals of those, never anything
        about one person. Listings and problem reports are saved, because other people need to see
        them or act on them.
      </p>

      <h2>Who processes your data</h2>
      <p>
        Pi Network (sign-in, payments and notifications), our hosting and database providers, and
        DeepSeek (AI features). We don&apos;t sell data or use it for advertising.
      </p>

      <h2>Deleting your data</h2>
      <p>
        Use &quot;Delete my data&quot; in Settings. Your username, wallet address, city, listings
        and problem reports are removed straight away. The code we make from your Pi ID stays, as
        explained above. So does a code for each wallet you paid from, so that one wallet can&apos;t
        come back as a new buyer. If buyers had reported problems and you come back later, your new
        record says that you started again and how many buyers there were, so that nobody can wipe a
        bad record clean. Trades stay without your name, but with the number of their payment on the
        Pi blockchain, so other people&apos;s records remain correct. Nobody can remove a payment
        from the Pi blockchain. If your Pro renews by itself, stop it first, because deleting your
        account here can&apos;t stop payments you approved in your wallet.
      </p>

      <h2>Contact</h2>
      <p>Questions about your data, or a request we should handle by hand: {CONTACT_EMAIL}</p>
    </Prose>
  );
}
