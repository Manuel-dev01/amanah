/**
 * Scam Shield, layer 1: patterns that are known scams in P2P Pi trading.
 *
 * Pure and dependency-free, so it runs instantly in the browser, works with no
 * connection or sign-in, and still works if the AI is down. It covers English,
 * Vietnamese and Indonesian; the AI layer handles everything else.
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
  "|frasa (?:sandi|pemulihan|rahasia)|24 kata|kata sandi dompet|kunci (?:pribadi|rahasia))";
const ASK =
  "(?:send|share|give|enter|type|provide|confirm|verify|submit|tell|need|input|paste|drop|import" +
  "|gửi|nhập|cung cấp|cho (?:tôi|mình|em|anh)|xác (?:minh|nhận)" +
  "|kirim|masukkan|berikan|bagikan|konfirmasi|verifikasi|minta)";

const RULES: Rule[] = [
  {
    code: "passphrase",
    severity: "critical",
    ignoreNegated: true,
    patterns: [
      new RegExp(`${ASK}[^.!?\\n]{0,60}${SECRET}`, "giu"),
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
      /\bsend\s+[\d.,]+\s*(?:pi|π)[^.!?\n]{0,30}(?:get|receive)\s+[\d.,]+\s*(?:pi|π)?\s*back\b/giu,
      /\bguaranteed (?:profit|returns?|income)\b/giu,
      /\b(?:claim|receive) (?:your )?(?:free )?pi airdrop\b/giu,
      /(?:nhân|gấp) (?:đôi|ba) (?:số )?pi|lợi nhuận (?:đảm bảo|cam kết)/giu,
      /(?:gandakan|lipat ?gandakan) pi|(?:keuntungan|profit) (?:pasti|dijamin)/giu,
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
    ],
  },
];

const NEGATION =
  /(?:never|do not|don't|dont|not to|no one should|won't|will not|không bao giờ|đừng|không nên|chớ|jangan|tidak akan|tidak pernah)[^.!?\n]{0,40}$/iu;

const URL_PATTERN = /\b(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:\/\S*)?/giu;
const OFFICIAL_HOSTS = ["minepi.com", "pinet.com"];

const isOfficial = (host: string) =>
  OFFICIAL_HOSTS.some((official) => host === official || host.endsWith(`.${official}`));

/** Lookalike of a Pi property: "minepi-wallet.com", "wallet-pi.net". */
export function isFakePiHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (isOfficial(host)) return false;
  if (/minepi|pinet|pi-?network|pi-?core/.test(host)) return true;
  const labels = host.split(/[.-]/);
  return (
    labels.some((label) => label === "pi" || /^pi(?:wallet|coin|kyc|browser)/.test(label)) &&
    /wallet|claim|airdrop|kyc|verify|unlock|mainnet|migrat|bonus/.test(host)
  );
}

function matches(rule: Rule, text: string): boolean {
  return rule.patterns.some((pattern) => {
    for (const match of text.matchAll(pattern)) {
      if (!rule.ignoreNegated || !NEGATION.test(text.slice(0, match.index))) return true;
    }
    return false;
  });
}

export function runRules(input: string): RuleHit[] {
  // Fold compatibility forms ("ｐａｓｓ") and drop zero-width characters, both
  // used to slip past filters.
  const text = input.normalize("NFKC").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "");
  const hits: RuleHit[] = RULES.filter((rule) => matches(rule, text)).map(({ code, severity }) => ({
    code,
    severity,
  }));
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
