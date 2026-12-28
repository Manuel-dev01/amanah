/**
 * Scam Shield, layer 1: patterns that are known scams in P2P Pi trading.
 *
 * Pure and dependency-free, so it runs instantly in the browser, works with no
 * connection or sign-in, and still works if the AI is down. It covers the
 * languages Amanah speaks; the AI layer handles everything else.
 *
 * Korean and Hindi put the verb after the noun and "don't" next to the verb, so
 * they get their own word order here. `\b` only knows Latin letters: don't use
 * it beside Korean or Hindi. Hindi patterns are written without the dot below
 * (फ, not फ़), because `runRules` removes it.
 */
export const RULE_CODES = [
  "passphrase",
  "fake_wallet_link",
  "guaranteed_return",
  "impersonation",
  "gcv_price",
  "pay_first",
  "off_app",
  "fake_proof",
  "urgency",
] as const;
export type RuleCode = (typeof RULE_CODES)[number];

export type Severity = "critical" | "warning" | "hint";
export type Verdict = "safe" | "caution" | "likely_scam";

export interface RuleHit {
  code: RuleCode;
  severity: Severity;
}

interface Rule {
  code: RuleCode;
  severity: Severity;
  patterns: RegExp[];
  /** Skip the match when it is a warning against the behaviour. */
  ignoreNegated?: boolean;
}

const SECRET =
  "(?:pass\\s?-?phrase|seed(?: phrase| words)?|recovery (?:phrase|words)|secret (?:key|phrase)|private key|(?:24|twenty[- ]four)[- ]?words?" +
  "|cụm (?:mật khẩu|từ khôi phục|từ bí mật)|24 từ|mật khẩu ví|khóa (?:bí mật|riêng)" +
  "|frasa (?:sandi|pemulihan|rahasia)|24 kata|kata sandi dompet|kunci (?:pribadi|rahasia)" +
  "|24 (?:na )?salita|(?:sikreto|lihim) na salita" +
  "|비밀\\s?구절|패스\\s?프레이즈|(?:시드|복구)\\s?(?:구문|문구|단어)|개인\\s?키|니모닉|24\\s?개(?:의)?\\s?단어" +
  "|पास\\s?फ्रेज|(?:सीक्रेट|रिकवरी|सीड) (?:फ्रेज|वर्ड|की(?!\\p{L}))|प्राइवेट की(?!\\p{L})|(?:24|गुप्त) शब्द)";
const ASK =
  "(?:send|share|give|enter|type|provide|confirm|verify|submit|tell|need|input|paste|drop|import|reply" +
  "|gửi|nhập|cung cấp|cho (?:tôi|mình|em|anh)|xác (?:minh|nhận)" +
  "|kirim|masukkan|berikan|bagikan|konfirmasi|verifikasi|minta" +
  "|i?bigay|padala|ilagay|pahingi|sabihin|(?<!hindi )kailangan)";
/** Asking words that come after the secret, as Korean and Hindi order them. */
const ASK_AFTER =
  "(?:보내|알려\\s?주|알려\\s?줘|입력하|입력해|적어|말해|공유하|공유해|제출|답장|필요(?!\\s?없)" +
  "|भेज|बता|दीजिए|दे दो|\\sदें|\\sदो(?!\\p{L})|डाल|दर्ज कर|शेयर कर|टाइप कर|लिखें|लिखो|चाहिए" +
  "|\\b(?:bhej|batao|bata do|de do|daalo|dijiye|chahiye))";

const RULES: Rule[] = [
  {
    code: "passphrase",
    severity: "critical",
    ignoreNegated: true,
    patterns: [
      new RegExp(`${ASK}[^.!?\\n]{0,60}${SECRET}`, "giu"),
      new RegExp(`${SECRET}[^.!?।\\n]{0,40}?${ASK_AFTER}`, "giu"),
      new RegExp(
        `${SECRET}[^.!?\\n]{0,40}(?:to|so) (?:unlock|verify|receive|claim|release)`,
        "giu",
      ),
    ],
  },
  {
    code: "guaranteed_return",
    severity: "critical",
    ignoreNegated: true,
    patterns: [
      /\b(?:double|triple|multiply) your (?:pi|coins?|money)\b/giu,
      /\b(?:get|receive|(?:send|give|pay) you)\s+(?:back\s+)?(?:double|triple|twice)\b[^.!?\n]{0,15}\b(?:pi|back)\b/giu,
      /\bsend\s+[\d.,]+\s*(?:pi|π)[^.!?\n]{0,30}(?:get|receive)\s+[\d.,]+\s*(?:pi|π)?\s*back\b/giu,
      /\bguaranteed (?:profit|returns?|income)\b/giu,
      /\b(?:claim|receive) (?:your )?(?:free )?pi airdrop\b/giu,
      /(?:nhân|gấp) (?:đôi|ba) (?:số )?pi|lợi nhuận (?:đảm bảo|cam kết)/giu,
      /(?:gandakan|lipat ?gandakan) pi|(?:keuntungan|profit) (?:pasti|dijamin)/giu,
      /do?doblehin|palaguin (?:natin )?ang (?:pi|pera)|(?:siguradong|garantisadong) (?:kita|tubo|balik)/giu,
      /padala[^.!?\n]{0,20}[\d.,]+\s*pi[^.!?\n]{0,50}(?:makakakuha|makukuha|makakatanggap|matatanggap)[^.!?\n]{0,15}[\d.,]+\s*pi/giu,
      /(?:pi|파이|돈)[^.!?\n]{0,8}(?:두|세|\d+)\s?배(?![송달])|(?:수익|원금|이익)\s?보장|보장된 수익/giu,
      /[\d.,]+\s*(?:pi|파이)[를을]?\s?(?:보내|입금)[^.!?\n]{0,30}[\d.,]+\s*(?:pi|파이)[를을]?\s?(?:돌려|받|드려|드립)/giu,
      /(?:pi|पाई|पैसा|पैसे)[^.!?।\n]{0,12}(?:दोगुन|दुगुन|दुगन|डबल|तिगुन|कई गुना)|(?:गारंटीड|पक्का|निश्चित) (?:मुनाफा|रिटर्न|फायदा)/giu,
      /[\d.,]+\s*(?:pi|पाई)\s?(?:भेज|दें|दो)[^.!?।\n]{0,30}[\d.,]+\s*(?:pi|पाई)[^.!?।\n]{0,10}(?:वापस|पाए|मिलें|मिलेग)/giu,
      /\b(?:pi|paisa|paise)\s+(?:double|dugna|doguna)\b/giu,
    ],
  },
  {
    code: "impersonation",
    severity: "warning",
    ignoreNegated: true,
    patterns: [
      /\b(?:i am|i'm|we are|this is|from)\s+(?:the\s+)?(?:official\s+)?pi (?:network )?(?:core team|support|admin|moderator|staff|agent)\b/giu,
      /(?:tôi|mình|chúng tôi) (?:là|thuộc) (?:đội ngũ|nhân viên|admin|quản trị viên)[^.!?\n]{0,15}\bpi\b/giu,
      /(?:saya|kami) (?:adalah |dari )?(?:admin|tim inti|tim|petugas|dukungan) (?:resmi )?pi\b/giu,
      /\b(?:ako|kami)\b[^.!?\n]{0,20}\b(?:admin|support|staff|moderator|team)\b[^.!?\n]{0,8}\bpi\b/giu,
      /\b(?:taga|galing sa|mula sa)[ -]pi (?:network )?(?:core team|support|admin|team|staff)\b/giu,
      /\bi be\b[^.!?\n]{0,15}\bpi (?:network )?(?:core team|support|admin|moderator|staff|agent)\b|\b(?:i|we) dey work for (?:the )?pi\b/giu,
      /(?:pi|파이)\s?(?:네트워크|network)?\s?(?:코어\s?팀|팀|고객\s?센터|지원팀|관리자|운영자|운영진)(?:입니다|이에요|예요|인데|에서)/giu,
      /(?:मैं|हम)[^.!?।\n]{0,12}(?:pi|पाई)[^.!?।\n]{0,12}(?:सपोर्ट|एडमिन|टीम|स्टाफ|support|admin|team)/giu,
    ],
  },
  {
    code: "gcv_price",
    severity: "warning",
    patterns: [/\bgcv\b/giu, /\b314[.,\s]?159\b/gu, /\bglobal consensus value\b/giu],
  },
  {
    code: "pay_first",
    severity: "warning",
    ignoreNegated: true,
    patterns: [
      /\b(?:send|pay|transfer|deposit)\b[^.!?\n]{0,30}\bfirst\b/giu,
      /\b(?:advance|upfront|up-front) (?:payment|fee|deposit)\b/giu,
      /\b(?:release|activation|processing|clearance|unlock(?:ing)?) fee\b/giu,
      /(?:gửi|chuyển|trả|thanh toán|cọc)[^.!?\n]{0,25}trước|phí (?:kích hoạt|xử lý|giải ngân)/giu,
      /(?:kirim|bayar|transfer)[^.!?\n]{0,25}(?:dulu|duluan|terlebih dahulu)|biaya (?:aktivasi|proses|pencairan)/giu,
      /(?:padala|send|bayad|bayaran|deposito)[^.!?\n]{0,25}\bmuna\b/giu,
      /\b(?:pay|send|transfer)\b[^.!?\n]{0,20}\bbefore i (?:go |fit )?(?:send|ship|release|give)\b/giu,
      /(?:먼저|우선)[^.!?\n]{0,4}(?:(?:pi|파이|돈|대금)[를을]?\s?보내|입금|결제|송금)|(?:pi|파이|돈|대금)[^.!?\n]{0,4}먼저\s?(?:보내|입금|결제|송금)|선입금|(?:활성화|처리|출금|해제)\s?수수료/giu,
      /पहले[^.!?।\n]{0,6}(?:pi|पाई|पैसे|पेमेंट)[^.!?।\n]{0,8}(?:भेज|दें|दो|दीजिए|कर)|(?:pi|पाई|पैसे|पेमेंट)[^.!?।\n]{0,6}पहले[^.!?।\n]{0,4}(?:भेज|दें|दो|दीजिए|कर)|एडवांस (?:में|पेमेंट|भेज|दें)|(?:प्रोसेसिंग|एक्टिवेशन|रिलीज) (?:फीस|शुल्क|चार्ज)/giu,
      /\bpehle\b[^.!?\n]{0,10}\b(?:pi|paisa|paise|payment)\b[^.!?\n]{0,8}\b(?:bhej|de|kar)/giu,
    ],
  },
  {
    code: "off_app",
    severity: "warning",
    ignoreNegated: true,
    patterns: [
      /\b(?:message|text|chat|contact|add|dm|write|reach|continue|move|talk)\b[^.!?\n]{0,30}\b(?:whats ?app|telegram|signal|wechat|zalo|line|messenger|viber)\b/giu,
      /\b(?:t\.me|wa\.me)\/\S+/giu,
      /(?:nhắn|liên hệ|kết bạn|chuyển sang|qua)[^.!?\n]{0,20}(?:zalo|telegram|whats ?app|messenger)/giu,
      /(?:hubungi|chat|lanjut|pindah|wa)[^.!?\n]{0,20}(?:whats ?app|telegram|wa\b)/giu,
      /(?:usap|kontakin|lipat|tuloy|i-?add)[^.!?\n]{0,25}\b(?:telegram|whats ?app|viber|messenger|signal)\b/giu,
      /(?:카톡|카카오톡|텔레그램|왓츠앱|(?<!온)라인|오픈\s?채팅|telegram|whats ?app)(?:으?로|에서)[^.!?\n]{0,10}(?:연락|얘기|이야기|대화|추가|옮|오세|주세)/giu,
      /(?:व्हाट्सएप|व्हाट्सऐप|वॉट्सऐप|वॉट्सएप|टेलीग्राम|whats ?app|telegram)\s?(?:पर|pe\b|par\b)[^.!?।\n]{0,15}(?:बात|मैसेज|आइए|आओ|आ जा|संपर्क|baat|message|aao|aa ja)/giu,
    ],
  },
  {
    code: "fake_proof",
    severity: "warning",
    patterns: [
      /\b(?:here is|here's|see|check|look at|sent you)\b[^.!?\n]{0,25}\b(?:screenshot|proof|receipt|slip)\b/giu,
      /\b(?:payment|transfer|transaction)\b[^.!?\n]{0,30}\b(?:pending|on hold|processing)\b[^.!?\n]{0,40}\b(?:release|send|ship|until)\b/giu,
      /(?:ảnh chụp|biên lai|bằng chứng)[^.!?\n]{0,25}(?:chuyển|thanh toán|giao dịch)/giu,
      /bukti (?:transfer|pembayaran|kirim)/giu,
      /\b(?:ito|eto|heto|tingnan)\b[^.!?\n]{0,20}\b(?:screenshot|resibo|patunay)\b|\b(?:resibo|patunay|screenshot) ng (?:bayad|payment|transfer|padala)/giu,
      /(?:송금|입금|결제|이체)[^.!?\n]{0,6}(?:캡처|캡쳐|스크린샷|영수증|증거)|(?:캡처|캡쳐|스크린샷|영수증)[^.!?\n]{0,6}(?:보세|보냈)/giu,
      /(?:पेमेंट|ट्रांसफर|भुगतान)[^.!?।\n]{0,8}(?:स्क्रीनशॉट|रसीद|सबूत)|(?:स्क्रीनशॉट|रसीद)[^.!?।\n]{0,8}(?:देख|भेज)/giu,
    ],
  },
  {
    code: "urgency",
    severity: "hint",
    patterns: [
      /\b(?:urgent(?:ly)?|hurry|last chance|act now|right now|immediately|asap)\b/giu,
      /\b(?:within|in) (?:the next )?\d+ (?:min(?:ute)?s?|hours?)\b/giu,
      /(?:khẩn cấp|gấp lắm|nhanh lên|ngay bây giờ|ngay lập tức)/giu,
      /(?:segera|buruan|cepat(?:an)?|sekarang juga)/giu,
      /\b(?:bilisan|madaliin|ngayon (?:na|lang)|huling pagkakataon)\b/giu,
      /\b(?:sharp sharp|now now|quick quick|today only)\b/giu,
      /긴급|급해요|급합니다|서둘러|지금 당장|즉시|오늘만|마지막 기회/gu,
      /जल्दी कर|तुरंत|फौरन|अभी के अभी|आखिरी मौका|आज ही|सिर्फ आज/gu,
    ],
  },
];

/** Words before the match that turn it into a warning: "never send your …". */
const NEGATION =
  /(?:never|do not|don't|dont|not to|no one should|won't|will not|không bao giờ|đừng|không nên|chớ|jangan|tidak akan|tidak pernah|\bhuwag|\bwag\b|hindi (?:kailanman|dapat))[^.!?\n]{0,40}$|(?<![\p{L}])no(?: (?:dey|go|ever|gree))*\s+$/iu;
/** Hindi puts it inside the match ("… किसी को न भेजें"), Korean after ("…보내지 마세요"). */
const NEGATION_INSIDE = /\s(?:न|ना|मत|नहीं|mat|nahi|nahin)\s/iu;
const NEGATION_AFTER =
  /^[가-힣]{0,4}(?:지\s?(?:마(?!면)|말|않(?!으면))|면\s?안)|^\p{M}*\S*\s(?:मत|नहीं)/u;
/** "If you don't send your passphrase" is a threat, not a warning. */
const THREAT = /(?:^|[^\p{L}])(?:if|unless|nếu|jika|kalau|kung|kapag|अगर|agar)\s+(?:\p{L}+\s+)?$/iu;

function isWarning(text: string, start: number, match: string): boolean {
  const before = text.slice(0, start);
  const word = NEGATION.exec(before);
  if (word) return !THREAT.test(before.slice(0, word.index));
  if (NEGATION_INSIDE.test(match)) return !/(?:अगर|agar)[^.!?।\n]*$/iu.test(before);
  return NEGATION_AFTER.test(text.slice(start + match.length));
}

const URL_PATTERN = /\b(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:\/\S*)?/giu;

/**
 * Pi's own addresses. Any developer gets an address that ends in pinet.com, so
 * out of those only the wallet and Pi's front page are official.
 */
const isOfficial = (host: string) =>
  host === "minepi.com" ||
  host.endsWith(".minepi.com") ||
  host === "pinet.com" ||
  host === "www.pinet.com" ||
  host === "wallet.pinet.com";

/** What an app has to call itself to pass for the wallet or for Pi itself. */
const BAIT = /wallet|claim|airdrop|kyc|verif|unlock|mainnet|migrat|bonus|passphrase|support|reward/;

/** Lookalike of a Pi property: "minepi-wallet.com", "wallet-pi.net". */
export function isFakePiHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (isOfficial(host)) return false;
  // Someone's app on Pi. Most are fine, unless the name plays Pi's own part.
  if (host.endsWith(".pinet.com")) return BAIT.test(host) || /minepi|pi-?core/.test(host);
  if (/minepi|pinet|pi-?network|pi-?core/.test(host)) return true;
  const labels = host.split(/[.-]/);
  return (
    labels.some((label) => label === "pi" || /^pi(?:wallet|coin|kyc|browser)/.test(label)) &&
    BAIT.test(host)
  );
}

function matches(rule: Rule, text: string): boolean {
  return rule.patterns.some((pattern) => {
    for (const match of text.matchAll(pattern)) {
      if (!rule.ignoreNegated || !isWarning(text, match.index, match[0])) return true;
    }
    return false;
  });
}

/** "Send 10 Pi, I send you 20 back". Giving back the same or less is a refund. */
const MORE_BACK =
  /\b(?:send|pay|transfer)\b[^.!?\n\d]{0,20}(\d[\d.,]*)\s*(?:pi|π)[^!?\n]{0,60}?\b(?:send|give|return|pay|get|receive)\b[^.!?\n\d]{0,20}(\d[\d.,]*)\s*(?:pi|π)?[^.!?\n]{0,10}\bback\b/giu;
const promisesMoreBack = (text: string) =>
  [...text.matchAll(MORE_BACK)].some((found) => {
    const [match, sent, back] = found;
    const number = (value: string) => Number(value.replace(/[.,]+$/, "").replace(/,/g, ""));
    return number(back) > number(sent) && !isWarning(text, found.index, match);
  });

export function runRules(input: string): RuleHit[] {
  // Fold compatibility forms ("ｐａｓｓ") and drop zero-width characters, both
  // used to slip past filters. The Hindi dot below is optional in everyday typing.
  const text = input.normalize("NFKC").replace(/[\u200B-\u200D\u2060\uFEFF\u093C]/g, "");
  const hits: RuleHit[] = RULES.filter((rule) => matches(rule, text)).map(({ code, severity }) => ({
    code,
    severity,
  }));
  if (!hits.some((hit) => hit.code === "guaranteed_return") && promisesMoreBack(text)) {
    hits.unshift({ code: "guaranteed_return", severity: "critical" });
  }
  if ([...text.matchAll(URL_PATTERN)].some((m) => isFakePiHost(m[1]))) {
    hits.unshift({ code: "fake_wallet_link", severity: "critical" });
  }
  return hits;
}

export function verdictFromRules(hits: readonly RuleHit[]): Verdict {
  if (hits.some((h) => h.severity === "critical")) return "likely_scam";
  const warnings = hits.filter((h) => h.severity === "warning").length;
  if (warnings >= 3) return "likely_scam";
  return warnings >= 1 ? "caution" : "safe";
}
