import { describe, expect, it } from "vitest";
import { parseScan } from "./scan";

const own = ["https://amanah.example"];

describe("parseScan", () => {
  it.each(["https://amanah.example/i/7Q3K9F7Q3K9F", "https://amanah.example/vi/i/7Q3K9F7Q3K9F"])(
    "opens our own link %s",
    (link) => expect(parseScan(link, own)).toEqual({ kind: "intent", id: "7Q3K9F7Q3K9F" }),
  );

  it.each(["AMN-7Q3K9F", "amn 7q3k9f", "7q3k9f"])("accepts the typed code %s", (code) => {
    expect(parseScan(code, own)).toEqual({ kind: "code", code: "7Q3K9F" });
  });

  it.each([
    "https://evil.example/i/7Q3K9F7Q3K9F",
    "https://amanah.example.evil.com/i/7Q3K9F7Q3K9F",
    "javascript:alert(1)",
    "GA6WCXZ4BYDPYZ3XTCQYZ7HVMMX6R5TAG27BHL6OYYAETIDZUI5CHWKM",
    "",
  ])("refuses %j", (value) => expect(parseScan(value, own)).toEqual({ kind: "unknown" }));
});
