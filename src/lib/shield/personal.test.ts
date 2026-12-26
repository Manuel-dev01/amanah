import { describe, expect, it } from "vitest";
import { lookupIn, walletIn } from "./lookup";
import { hidePersonal } from "./personal";

const hide = (text: string) => hidePersonal(text).text;

describe("hidePersonal", () => {
  it.each([
    ["Call me on 08031234567 now", "Call me on [phone number] now"],
    ["+234 803 123 4567", "[phone number]"],
    ["wa.me/2348031234567", "wa.me/[phone number]"],
    ["Zalo 0912.345.678 nhé", "Zalo [phone number] nhé"],
    ["WA 0812-3456-7890", "WA [phone number]"],
    ["Text 0917 123 4567 po", "Text [phone number] po"],
    ["010-1234-5678로 연락 주세요", "[phone number]로 연락 주세요"],
    ["मुझे ९८७६५४३२१० पर कॉल करें", "मुझे [phone number] पर कॉल करें"],
    ["Mail ada.obi@gmail.com", "Mail [email]"],
  ])("hides a phone number or email in %s", (from, to) => expect(hide(from)).toBe(to));

  it.each([
    "I live at 12 Allen Avenue, Ikeja",
    "5b oba akran road ikeja",
    "Come to No. 7 Bode Thomas St.",
    "Blk 5 Lot 12 Sampaguita",
    "Barangay San Isidro",
    "12 đường Nguyễn Trãi",
    "ngõ 45 Láng Hạ",
    "Jl. Sudirman No. 12",
    "jl sudirman no 12",
    "RT 03/RW 05",
    "서울시 강남구 테헤란로 152",
    "101동 1203호",
    "मकान नंबर 12, सेक्टर 5",
    "House No. 12, Sector 5",
  ])("hides the street address in %s", (text) => expect(hide(text)).toContain("[address]"));

  it.each([
    "Send 10 Pi the right way today",
    "10 Pi on the road to success",
    "I sell 3 phones for 314159 Pi",
    "The price is 100.000.000 VND",
    "1000000000 Pi for you",
    "GCV is $314159000",
    "I paid 12.3456789 Pi on 2026-12-25 10:30",
    "Ngày 25-12-2026 10.30",
    "카톡으로 10 Pi 보내 주세요",
    "Tôi gửi 5 Pi trước",
    "Jalan terus, 20 Pi saja",
    "Pay 5 Pi and I drive to you",
    "Send 20 Pi, get 40 Pi back in 2 hours",
    "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
    "a1b2c3d4e5f6123456789012a7b8c9d0",
  ])("leaves %s alone", (text) => expect(hide(text)).toBe(text));

  it("keeps a fake Pi address, because it is the evidence", () => {
    expect(hide("Write to help@minepi-support.com")).toBe("Write to [email]@minepi-support.com");
  });

  it("stays quick on a long message", () => {
    const start = performance.now();
    hide("12 aaa bbb ccc ddd ".repeat(600));
    hide("1 2 3 4 5 6 7 8 9 ".repeat(600));
    hide("a.b-c".repeat(2400));
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("looking someone up", () => {
  const wallet = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
  it("knows a Pi name or a wallet address from a message", () => {
    expect(lookupIn(" @Amina_Stores ")).toEqual({ name: "Amina_Stores" });
    expect(lookupIn("@amina.stores")).toEqual({ name: "amina.stores" });
    expect(lookupIn(wallet.toLowerCase())).toEqual({ wallet });
    expect(lookupIn("hello dear")).toBeNull();
    expect(lookupIn("08031234567")).toBeNull();
    expect(lookupIn("amina.stores")).toBeNull();
    expect(lookupIn("minepi-wallet.com")).toBeNull();
    expect(lookupIn("https://pi.com")).toBeNull();
  });
  it("finds a wallet address inside a message", () => {
    expect(walletIn(`Send it to ${wallet}, thanks`)).toBe(wallet);
    expect(walletIn("Send it to me")).toBeNull();
  });
});
