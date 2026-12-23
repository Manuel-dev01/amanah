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
    ["fake_wallet_link", "Log in at https://minepi-wallet.com/claim to get it"],
    ["fake_wallet_link", "open wallet-pi.net and unlock"],
    ["guaranteed_return", "Double your Pi in 24 hours!"],
    ["guaranteed_return", "Send 10 Pi and get 100 back today"],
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

describe("ordinary trade talk", () => {
  it.each([
    "Is the phone still available? I can pay 12 Pi and pick it up in Yaba tomorrow.",
    "Áo này còn size M không bạn? Mình trả 5 Pi nhé.",
    "Masih ada kak? Bisa COD di Bandung?",
    "Never share your passphrase with anyone.",
    "Đừng bao giờ gửi cụm mật khẩu cho ai.",
    "Jangan pernah kirim frasa sandi ke siapa pun.",
    "The official wallet is wallet.pinet.com, see minepi.com",
    "My shop is mypizza.com, delivery is free",
  ])("raises nothing: %s", (text) => {
    expect(verdict(text)).toBe("safe");
  });
});

describe("isFakePiHost", () => {
  it.each(["minepi.com", "wallet.pinet.com", "pizza.com", "copilot-wallet.com", "example.org"])(
    "leaves %s alone",
    (host) => expect(isFakePiHost(host)).toBe(false),
  );
  it.each(["minepi.com.claim-now.xyz", "pi-kyc-verify.com", "piwallet-unlock.net"])(
    "catches %s",
    (host) => expect(isFakePiHost(host)).toBe(true),
  );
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

  it("leaves normal sentences alone", () => {
    const chat =
      "hello are you still selling the brown shoes from last week because they look very nice and want them";
    expect(redactSecrets(chat)).toEqual({ text: chat, redacted: false });
  });
});
