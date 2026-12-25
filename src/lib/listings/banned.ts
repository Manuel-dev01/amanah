/**
 * Things that may not be sold through Amanah. A word list can't catch everything,
 * so the shop also has a report button. Kept short and plain on purpose: a wrong
 * hit stops an honest seller.
 */
export type BannedKind = "weapons" | "drugs" | "adult" | "money" | "accounts" | "stolen";

const WORDS: Record<BannedKind, string[]> = {
  weapons: [
    "gun|guns|pistol|rifle|shotgun|ammunition|ammo|bullets|grenade|explosives?|firearms?",
    "súng|đạn dược|thuốc nổ|senjata api|amunisi|pistola|granada|바주카|권총|소총|실탄|폭약",
    "बंदूक|पिस्तौल|कारतूस|बारूद",
  ],
  drugs: [
    "cocaine|heroin|cannabis|marijuana|weed|tramadol|codeine|meth|ecstasy|lsd|fentanyl",
    "ma túy|cần sa|narkoba|ganja|sabu|shabu|marihuwana|마약|대마초|필로폰",
    "गांजा|चरस|हेरोइन|colos",
  ],
  adult: [
    "porn|pornography|escort|escorts|sex tape|nudes?|khiêu dâm|gái gọi|bokep|포르노|야동|अश्लील",
  ],
  money: [
    "(?:buy|sell|swap|exchange|convert|trade)(?:ing)?(?: my| your)? (?:pi|pi ?coins?|usdt|bitcoin|btc|crypto)",
    "pi (?:for|to) (?:cash|naira|dollars?|usd|usdt|vnd|peso|pesos|rupiah|rupees|won)",
    "(?:usdt|bitcoin|btc|crypto|cash) for pi|gift cards?|p2p",
    "(?:mua|bán|đổi) pi|(?:jual|beli|tukar) pi|(?:bili|benta|palit) (?:ng )?pi|파이 ?(?:판매|구매|환전)",
  ],
  accounts: [
    "(?:pi|kyc|bank|facebook|gmail) accounts?|kyc (?:pass|service|verification)|passports?|driver'?s licen[cs]e|fake (?:id|ids|documents?)",
    "tài khoản pi|akun pi|파이 ?계정|पासपोर्ट",
  ],
  stolen: ["stolen|counterfeit|đồ ăn cắp|barang curian|nakaw|장물|위조|चोरी का"],
};

// Word edges that also work for letters outside English, which \b doesn't know.
const RULES = Object.entries(WORDS).map(
  ([kind, words]) =>
    [
      kind as BannedKind,
      new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{M}\\p{N}])`, "iu"),
    ] as const,
);
/** Ordinary things that contain one of the words. */
const FINE =
  /\b(?:toy|water|glue|spray|heat|massage|nail|staple) guns?\b|\bsea ?weed\b|\bweed ?killer\b|\bpassport (?:cover|holder|case|photo)s?\b|\bnude (?:colou?r|shoes|heels|lipstick)\b/giu;

export function findBanned(text: string): BannedKind | null {
  const plain = text.normalize("NFC").replace(FINE, " ");
  return RULES.find(([, rule]) => rule.test(plain))?.[0] ?? null;
}
