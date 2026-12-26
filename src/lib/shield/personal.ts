import { isFakePiHost } from "./rules";

/**
 * Hides phone numbers, email addresses and street addresses before a message
 * goes to the AI, which can judge a scam without them. Runs on the phone, so
 * they never leave it, and again on the server.
 *
 * It looks for the ways people write these in the languages Amanah speaks. It
 * can't catch everything, and names stay in: the screen says both. Prices, Pi
 * amounts and dates must survive, because the AI needs them.
 */
const PHONE =
  /(?<![A-Za-z\p{Nd}_$₦₫₱₩₹])(?:\+\s?)?\(?\p{Nd}(?:[ ().\-–]{0,2}\p{Nd}){8,14}(?!\p{Nd})/gu;
const DATE =
  /^\p{Nd}{4}([-.])\p{Nd}{1,2}\1\p{Nd}{1,2}(?!\p{Nd})|^\p{Nd}{1,2}([-.])\p{Nd}{1,2}\2\p{Nd}{4}/u;
/** "100.000.000". A phone number isn't grouped in threes with dots like this. */
const GROUPED = /^[1-9]\p{Nd}{0,2}(?:\.\p{Nd}{3})+$/u;
const DECIMAL = /^\p{Nd}+\.\p{Nd}+$/u;
const MONEY_AFTER =
  /^\s?(?:pi\b|π|파이|원|usdt?\b|dollars?\b|ngn\b|naira\b|vnd\b|đ|₫|idr\b|php\b|pesos?\b|krw\b|inr\b|rs\b)/iu;

const EMAIL = /[\p{L}\p{N}._%+-]{1,64}@((?:[\p{L}\p{N}-]{1,63}\.){1,4}\p{L}{2,24})/gu;

/** Words that show a number belongs to a sentence, not to a street. */
const NOT_A_STREET =
  "(?!(?:pi|the|a|an|on|for|of|in|at|to|by|my|me|your|this|that|every|per|from|and|or|is|are|was|min|mins|minutes?|hours?|days?|weeks?|months?|am|pm|times?|pcs|pieces?|all|by|down|up|off|no|more|people|usd|dollars?)\\b)";
const CAPITAL = "(?!Pi\\b)\\p{Lu}[\\p{L}\\p{M}'’.]{0,20}";
const NUMBER = "\\p{Nd}{1,5}[A-Za-z]?(?:\\s?[-/]\\s?\\p{Nd}{1,4}[A-Za-z]?)?";

const ADDRESSES = [
  // 12 Allen Avenue, 5b oba akran road
  new RegExp(
    `(?:\\bno\\.?\\s?|#)?(?<![\\p{L}\\p{Nd}.,])${NUMBER},?\\s+(?:${NOT_A_STREET}[\\p{L}'’.]{2,20}\\s+){1,4}(?:street|road|avenue|boulevard|crescent|highway|expressway)\\b`,
    "giu",
  ),
  // The same with short or everyday words, which only count with capitals.
  new RegExp(
    `(?:\\b[Nn]o\\.?\\s?|#)?(?<![\\p{L}\\p{Nd}.,])${NUMBER},?\\s+(?:${CAPITAL}\\s+){1,4}(?:St|Rd|Ave|Blvd|Lane|Ln|Close|Drive|Dr|Way|Court|Estate|Hwy)\\b\\.?`,
    "gu",
  ),
  // House No. 12, Sector 5. Flat 3B. Blk 5 Lot 12
  /\b(?:house|flat|plot|apartment|apt|room)\s?(?:no\.?|number|#)\s?\p{Nd}{1,5}[A-Za-z]?(?:,?\s*(?:sector|phase|block)\s*\p{Nd}{1,3}[A-Za-z]?)?/giu,
  /\b(?:Flat|Apartment|Apt)\s\p{Nd}{1,4}[A-Za-z]?\b(?:,?\s*(?:Sector|Phase|Block)\s*\p{Nd}{1,3}[A-Za-z]?)?/gu,
  /\bbl(?:oc)?k\.?\s*\p{Nd}{1,4},?\s*lot\.?\s*\p{Nd}{1,4}/giu,
  new RegExp(`\\b(?:Brgy\\.?|Barangay)\\s+${CAPITAL}(?:\\s+${CAPITAL}){0,2}`, "gu"),
  // 12 đường Nguyễn Trãi, ngõ 45 Láng Hạ
  new RegExp(
    `(?:[Ss]ố\\s)?(?:nhà\\s)?${NUMBER}(?:/\\p{Nd}{1,4}){0,2},?\\s+(?:đường|phố|ngõ|hẻm|ngách)\\s+(?:\\p{Nd}{1,4}\\s*)?${CAPITAL}(?:\\s+${CAPITAL}){0,3}`,
    "gu",
  ),
  new RegExp(
    `(?<!\\p{L})(?:[Đđ]ường|[Pp]hố|[Nn]gõ|[Hh]ẻm)\\s+(?:\\p{Nd}{1,4}[,\\s]+)?${CAPITAL}(?:\\s+${CAPITAL}){0,3}(?:,?\\s+số\\s+\\p{Nd}{1,4})?`,
    "gu",
  ),
  // Jl. Sudirman No. 12, RT 03/RW 05
  /\b(?:jl|jln|jalan|gg|gang)\b\.?\s+(?:[\p{L}.]{2,20}\s+){1,4}(?:no\.?|nomor)\s*\p{Nd}{1,4}[A-Za-z]?(?:,?\s*rt\.?\s*\p{Nd}{1,3}\s*\/\s*rw\.?\s*\p{Nd}{1,3})?/giu,
  new RegExp(
    `\\b(?:Jl|Jln|Jalan|Gg)\\.?\\s+${CAPITAL}(?:\\s+${CAPITAL}){0,3}(?:\\s+\\p{Nd}{1,4})?`,
    "gu",
  ),
  /\brt\.?\s*\p{Nd}{1,3}\s*\/\s*rw\.?\s*\p{Nd}{1,3}/giu,
  // 강남구 테헤란로 152, 역삼동 737번지, 101동 1203호
  /(?:[가-힣]{1,6}(?:특별시|광역시|시|도)\s?)?[가-힣]{1,6}(?:구|군|읍|면)\s[가-힣\d]{1,10}(?:대로|로|길)\s?\d{1,4}(?:-\d{1,3})?(?:번길\s?\d{1,4})?(?:,?\s?\d{1,4}동)?(?:\s?\d{1,4}호)?/gu,
  /[가-힣]{1,6}동\s?\d{1,4}(?:-\d{1,4})?번지/gu,
  /\d{1,4}동\s?\d{1,4}호/gu,
  // मकान नंबर 12, गांधी रोड 5
  /(?:मकान|फ्लैट|प्लॉट|घर)\s?(?:नंबर|नं\.?|संख्या)\s?[\p{Nd}A-Za-z/-]{1,8}(?:,?\s*सेक्टर\s?\p{Nd}{1,3})?/gu,
  /[\p{L}\p{M}]{2,20}\s(?:रोड|मार्ग|गली|नगर)\s?(?:नंबर\s?)?\p{Nd}{1,4}/gu,
];

export const HIDDEN = {
  phone: "[phone number]",
  email: "[email]",
  address: "[address]",
} as const;

export function hidePersonal(text: string): { text: string; hidden: boolean } {
  let out = text.replace(EMAIL, (_, host: string) =>
    // Where it pretends to come from is the evidence, so that part stays.
    isFakePiHost(host) ? `${HIDDEN.email}@${host}` : HIDDEN.email,
  );
  for (const pattern of ADDRESSES) out = out.replace(pattern, HIDDEN.address);
  out = out.replace(PHONE, (match, offset: number, whole: string) => {
    const isOther =
      DATE.test(match) ||
      GROUPED.test(match) ||
      DECIMAL.test(match) ||
      MONEY_AFTER.test(whole.slice(offset + match.length));
    return isOther ? match : HIDDEN.phone;
  });
  return { text: out, hidden: out !== text };
}
