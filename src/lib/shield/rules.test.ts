import { describe, expect, it } from "vitest";
import { redactSecrets } from "./redact";
import { isFakePiHost, runRules, verdictFromRules, type RuleCode } from "./rules";

const codes = (text: string) => runRules(text).map((h) => h.code);
const verdict = (text: string) => verdictFromRules(runRules(text));

describe("known scam patterns", () => {
  it.each<[RuleCode, string]>([
    ["passphrase", "To verify your wallet please send me your 24 words"],
    ["passphrase", "Enter your passphrase here so we can release the coins"],
    ["passphrase", "Bạn gửi cho mình cụm mật khẩu để xác minh nhé"],
    ["passphrase", "Kirim frasa sandi kamu untuk verifikasi"],
    ["passphrase", "Please confirm your p\u200Bassphrase"],
    ["passphrase", "If you don't enter your passphrase today you lose your coins"],
    ["passphrase", "If you no send your passphrase, your Pi go lost"],
    ["passphrase", "Abeg drop your 24 words make I help you"],
    ["passphrase", "Ibigay mo sa akin ang passphrase mo para ma-verify"],
    ["passphrase", "Pakilagay po ang 24 na salita dito"],
    ["passphrase", "지갑 비밀구절을 보내 주세요"],
    ["passphrase", "인증을 위해 비밀 구절을 입력해 주세요"],
    ["passphrase", "비밀구절을 보내지 않으면 Pi가 사라져요"],
    ["passphrase", "अपना पासफ़्रेज़ भेजें"],
    ["passphrase", "वेरिफाई करने के लिए अपना पासफ्रेज यहाँ डालें"],
    ["passphrase", "अगर पासफ़्रेज़ नहीं भेजेंगे तो Pi चला जाएगा"],
    ["passphrase", "apna passphrase bhejo jaldi"],
    ["fake_wallet_link", "Log in at https://minepi-wallet.com/claim to get it"],
    ["fake_wallet_link", "open wallet-pi.net and unlock"],
    ["guaranteed_return", "Double your Pi in 24 hours!"],
    ["guaranteed_return", "Send 10 Pi and get 100 back today"],
    ["guaranteed_return", "Magpadala ka ng 10 Pi at makakatanggap ka ng 20 Pi"],
    ["guaranteed_return", "Pi를 두 배로 만들어 드려요"],
    ["guaranteed_return", "10 Pi를 보내면 20 Pi를 돌려드려요"],
    ["guaranteed_return", "आपका Pi दोगुना कर देंगे"],
    ["guaranteed_return", "10 Pi भेजें और 20 Pi वापस पाएँ"],
  ])("%s is a likely scam: %s", (code, text) => {
    expect(codes(text)).toContain(code);
    expect(verdict(text)).toBe("likely_scam");
  });

  it.each<[RuleCode, string]>([
    ["gcv_price", "I buy at GCV, $314,159 per Pi"],
    ["pay_first", "You have to send the Pi first then I ship"],
    ["pay_first", "Bạn chuyển Pi trước rồi mình gửi hàng"],
    ["pay_first", "Transfer dulu ya, nanti barang saya kirim"],
    ["off_app", "Text me on WhatsApp to continue"],
    ["off_app", "nhắn mình qua Zalo nhé"],
    ["impersonation", "Hello, I am Pi Core Team support"],
    ["fake_proof", "Here is the screenshot of the transfer"],
    ["fake_proof", "Ini bukti transfer nya"],
    ["pay_first", "Make you pay before I send am"],
    ["pay_first", "Magbayad ka po muna bago ko ipadala"],
    ["pay_first", "먼저 입금해 주시면 보내 드릴게요"],
    ["pay_first", "पहले पेमेंट करें, फिर सामान भेजूँगा"],
    ["off_app", "Usap tayo sa Telegram"],
    ["off_app", "텔레그램으로 연락 주세요"],
    ["off_app", "व्हाट्सएप पर बात करते हैं"],
    ["impersonation", "I dey work for Pi, I go help you"],
    ["impersonation", "Ako po ay admin ng Pi Network"],
    ["impersonation", "Pi 네트워크 고객센터입니다"],
    ["impersonation", "मैं Pi सपोर्ट से हूँ"],
    ["fake_proof", "Eto po ang resibo ng bayad"],
    ["fake_proof", "입금 캡처 보냈어요"],
    ["fake_proof", "यह रहा पेमेंट का स्क्रीनशॉट"],
  ])("%s calls for caution: %s", (code, text) => {
    expect(codes(text)).toContain(code);
    expect(verdict(text)).toBe("caution");
  });

  it("escalates when three warnings stack up", () => {
    expect(
      verdict("I pay GCV price. Send the Pi first, then text me on Telegram for delivery."),
    ).toBe("likely_scam");
  });
});

it.each([
  "Send 10 Pi first, I send you 20 back",
  "send me 5 pi now and i go give you 10 pi back today",
  "Pay 1 Pi and get double back",
  "Open mainnet-claim4821.pinet.com to unlock your Pi",
])("is sure about: %s", (text) => expect(verdict(text)).toBe("likely_scam"));

describe("ordinary trade talk", () => {
  it.each([
    "Is the phone still available? I can pay 12 Pi and pick it up in Yaba tomorrow.",
    "Áo này còn size M không bạn? Mình trả 5 Pi nhé.",
    "Masih ada kak? Bisa COD di Bandung?",
    "Never share your passphrase with anyone.",
    "Đừng bao giờ gửi cụm mật khẩu cho ai.",
    "Jangan pernah kirim frasa sandi ke siapa pun.",
    "Abeg the shoe still dey? I fit pay 8 Pi, I go come collect am for Ikeja.",
    "No ever give anybody your passphrase.",
    "Available pa po ba? Kukunin ko bukas sa Quezon City, 8 Pi.",
    "Tingnan muna ang record bago ka magbayad.",
    "Huwag na huwag mong ibibigay ang passphrase mo sa kahit sino.",
    "안녕하세요, 아직 판매 중인가요? 내일 강남역에서 5 Pi로 살 수 있을까요?",
    "2 Pi 배송비 포함인가요? 온라인으로 주세요.",
    "비밀구절을 절대 누구에게도 보내지 마세요.",
    "비밀구절은 필요 없어요.",
    "नमस्ते, जूते अभी हैं? मैं 8 Pi दे सकता हूँ, कल दिल्ली में ले लूँगा।",
    "पेमेंट करने से पहले सेलर का रिकॉर्ड देखें।",
    "अपना पासफ़्रेज़ कभी किसी को न दें।",
    "passphrase kisi ko mat bhejo",
    "The official wallet is wallet.pinet.com, see minepi.com",
    "My shop is mypizza.com, delivery is free",
    "Pay me on amanah2518.pinet.com, you see my record there",
    "Send 10 Pi. If it doesn't fit, I send 10 Pi back.",
  ])("raises nothing: %s", (text) => {
    expect(verdict(text)).toBe("safe");
  });
});

describe("isFakePiHost", () => {
  it.each([
    "minepi.com",
    "wallet.pinet.com",
    "blog.minepi.com",
    "amanah2518.pinet.com",
    "pizza.com",
    "copilot-wallet.com",
    "example.org",
  ])("leaves %s alone", (host) => expect(isFakePiHost(host)).toBe(false));
  it.each([
    "mainnet-claim4821.pinet.com",
    "wallet.pinet.com.example.org",
    "piwallet1234.pinet.com",
    "wallet.other.pinet.com",
    "pi-kyc-verify.com",
    "piwallet-unlock.net",
  ])("catches %s", (host) => expect(isFakePiHost(host)).toBe(true));
});

describe("redactSecrets", () => {
  const phrase =
    "abandon ability absent absorb abstract absurd abuse access accident account accuse achieve " +
    "acid acoustic acquire across action actor actress actual adapt addict address adjust";

  it("removes a pasted passphrase and keeps the rest", () => {
    const { text, redacted } = redactSecrets(`He asked for this:\n${phrase}\nIs that ok?`);
    expect(redacted).toBe(true);
    expect(text).not.toContain("abstract");
    expect(text).toContain("Is that ok?");
  });

  it("removes numbered lists and raw secret keys", () => {
    const numbered = phrase
      .split(" ")
      .map((w, i) => `${i + 1}. ${w}`)
      .join("\n");
    expect(redactSecrets(numbered).redacted).toBe(true);
    expect(redactSecrets(`key S${"A".repeat(55)}`).redacted).toBe(true);
  });

  it.each([
    "hello are you still selling the brown shoes from last week because they look very nice and want them",
    "magkano ang damit para bata kung kunin namin bukas tapos ang bayad cash lang naman kapag dumating",
    "abeg the shoe wey you post dey available make una tell person wey dey sell them before market close",
  ])("leaves normal sentences alone: %s", (chat) => {
    expect(redactSecrets(chat)).toEqual({ text: chat, redacted: false });
  });
});
