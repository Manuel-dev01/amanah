/**
 * Drafts the app's texts in another language with the AI: once to translate,
 * once to read it again as an editor. Keeps what is already translated, so run
 * it after adding English texts. A native speaker still has to read the result.
 *   npm run translate -- ko
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createTranslator } from "use-intl/core";
import { z } from "zod";
import { locales, type Locale } from "@/i18n/routing";
import { askAi } from "@/lib/ai";

type Tree = { [key: string]: string | Tree };
type Flat = Record<string, string>;

const STYLE: Record<Exclude<Locale, "en">, string> = {
  vi: "Vietnamese, everyday and polite, using bạn. passphrase = cụm mật khẩu ví.",
  id: "Indonesian, everyday, using kamu. passphrase = frasa sandi.",
  tl: "Filipino (Tagalog) the way people in the Philippines really text and shop: natural Taglish (puwede, huwag, message), not deep or literary words. Keep these English words: wallet, passphrase, seller, buyer, record, trade, scam, link, code, invite, screenshot. Use mo/ka, friendly but respectful.",
  ko: "Korean in the friendly 해요 style. passphrase = 비밀구절. wallet = 지갑. Pioneer = 파이오니어. Scam Shield = 스캠 실드. trading record = 거래 기록. trade = 거래. seller = 판매자. buyer = 구매자. Never use 당신; leave out the subject instead. Instructions to the reader end in -세요, short button labels in -하기 or a noun. Add particles that work after any name, such as {name}님.",
  hi: "Hindi in Devanagari, simple spoken Hindi using आप, with the English loanwords people really use written in Devanagari: वॉलेट, पासफ़्रेज़, पेमेंट, स्कैन, लिंक, कोड, स्कैम, रिकॉर्ड. Avoid heavy Sanskrit words. seller = सेलर, buyer = खरीदार. Avoid gendered verb forms for the reader where possible.",
  pcm: "Nigerian Pidgin (Naijá) as people in Lagos and Accra write it on WhatsApp: simple spelling without accents (this, the, that, dey, when, their), warm and clear. Keep these English words: wallet, passphrase, seller, buyer, record, trade, scam, link, code, invite, linked. Don't overdo it: it must read easily and stay respectful.",
};

const RULES = `You translate the texts of Amanah, a phone app where people who buy and sell with the Pi cryptocurrency check each other's trading record before they pay.

Rules:
- Write what a good local app would say. Short plain sentences for people with little schooling. Buttons stay as short as in English.
- Keep the exact meaning. These texts are about money and safety, so never add, soften or drop a promise, a warning or a "not".
- Never translate: Amanah, Amanah Pro, Pi, Test Pi, Pi Browser, Pi Network, Pi Core Team, PiNet, GCV, QR, AI, WhatsApp, wallet.pinet.com, AMN codes, URLs.
- Placeholders such as {name} stay exactly as they are. In ICU messages such as {count, plural, =0 {...} one {# sale} other {# sales}} keep the name, the word "plural", the # signs and every =0 branch, translate only the words inside branches, write =1 instead of one, and leave =1 out if the language doesn't need it ("other" is always required).
- An apostrophe followed by a brace breaks the format, so never write '{.
- Keys tell you where a text appears. "Shield.example" is a made-up scam message: it must still promise 20 Pi back for 10 Pi and ask for the wallet passphrase.
- "It arrived" and "say it arrived" are about the goods the buyer paid for, never about the money.
- "Wallet linked" only means that someone paid from that wallet once. Never translate it as verified, confirmed or trusted.
- Use the same word for the same thing everywhere.`;

const flatten = (tree: Tree, prefix = ""): Flat =>
  Object.assign(
    {},
    ...Object.entries(tree).map(([key, value]) =>
      typeof value === "string" ? { [prefix + key]: value } : flatten(value, `${prefix}${key}.`),
    ),
  ) as Flat;

function build(shape: Tree, flat: Flat, prefix = ""): Tree {
  return Object.fromEntries(
    Object.entries(shape).map(([key, value]) => [
      key,
      typeof value === "string" ? flat[prefix + key] : build(value, flat, `${prefix}${key}.`),
    ]),
  );
}

const names = (text: string) =>
  [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort().join();

/** Whether a translation still works as a message with the same gaps to fill. */
function usable(locale: Locale, english: string, text: unknown): text is string {
  if (typeof text !== "string" || text.trim() === "" || names(text) !== names(english))
    return false;
  if ((english.match(/=0 \{/g) ?? []).length !== (text.match(/=0 \{/g) ?? []).length) return false;
  try {
    const t = createTranslator({
      locale,
      messages: { text },
      onError: (error) => {
        throw error;
      },
    }) as (key: string, values: object) => string;
    for (const n of [0, 1, 3]) {
      t(
        "text",
        Object.fromEntries(
          names(english)
            .split(",")
            .filter(Boolean)
            .map((k) => [k, n]),
        ),
      );
    }
    return true;
  } catch {
    return false;
  }
}

async function ask(locale: Exclude<Locale, "en">, task: string, texts: object, keys: string[]) {
  const answer = await askAi({
    depth: "careful",
    system: `${RULES}\n\nLanguage and style: ${STYLE[locale]}\n\n${task} Answer with an object that has exactly the same keys.`,
    text: JSON.stringify(texts, null, 1),
    schema: z.object(Object.fromEntries(keys.map((key) => [key, z.string()]))).partial(),
  });
  return (answer?.output ?? {}) as Partial<Flat>;
}

async function draft(locale: Exclude<Locale, "en">, english: Flat, keys: string[]): Promise<Flat> {
  const done: Flat = {};
  for (let attempt = 1; attempt <= 4; attempt++) {
    const open = keys.filter((key) => !(key in done));
    if (open.length === 0) break;
    const texts = Object.fromEntries(open.map((key) => [key, english[key]]));
    const first = await ask(locale, "Translate every value.", texts, open);
    for (const key of open) if (usable(locale, english[key], first[key])) done[key] = first[key]!;
  }
  const pairs = Object.fromEntries(
    Object.entries(done).map(([key, text]) => [key, { english: english[key], translation: text }]),
  );
  const better = await ask(
    locale,
    "You are now a strict native editor. Correct each translation where it is wrong, stiff, unnatural or loses meaning, and return the final text for every key as a plain string.",
    pairs,
    Object.keys(done),
  );
  for (const key of Object.keys(done)) {
    if (usable(locale, english[key], better[key])) done[key] = better[key]!;
  }
  return done;
}

async function main() {
  const locale = locales.find((name) => name === process.argv[2]);
  if (!locale || locale === "en")
    throw new Error(`Choose one of: ${Object.keys(STYLE).join(", ")}`);
  const file = `messages/${locale}.json`;
  const shape = JSON.parse(readFileSync("messages/en.json", "utf8")) as Tree;
  const english = flatten(shape);
  const known = existsSync(file) ? flatten(JSON.parse(readFileSync(file, "utf8")) as Tree) : {};
  const missing = Object.keys(english).filter((key) => !(key in known));
  const chunks = Array.from({ length: Math.ceil(missing.length / 18) }, (_, i) =>
    missing.slice(i * 18, i * 18 + 18),
  );
  const drafted = Object.assign(
    {},
    ...(await Promise.all(chunks.map((keys) => draft(locale, english, keys)))),
  ) as Flat;
  const all = { ...known, ...drafted };
  const left = Object.keys(english).filter((key) => !(key in all));
  // English for now: the app must never show an empty line.
  for (const key of left) all[key] = english[key];
  writeFileSync(file, JSON.stringify(build(shape, all), null, 2) + "\n");
  console.log(`${file}: ${missing.length - left.length} drafted`);
  if (left.length > 0) console.log("STILL ENGLISH:", left.join(", "));
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
