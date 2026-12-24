import { describe, expect, it } from "vitest";
import { parseScan } from "./scan";

const own = ["https://amanah.example"];

describe("parseScan", () => {
  it.each(["https://amanah.example/i/7Q3K9F7Q3K9F", "https://amanah.example/vi/i/7Q3K9F7Q3K9F"])(
    "opens our own link %s",
    (link) => expect(parseScan(link, own)).toEqual({ kind: "intent", id: "7Q3K9F7Q3K9F" }),
  );

  it.each([
    ["https://amanah.example/vi/s/ada-fabrics", "/s/ada-fabrics"],
    ["https://amanah.example/u/ada.b/", "/u/ada.b"],
    ["https://amanah.example/join/ada_b", "/join/ada_b"],
  ])("opens the page %s", (link, path) => {
    expect(parseScan(link, own)).toEqual({ kind: "page", path });
  });

  it.each(["AMN-7Q3K9F", "amn 7q3k9f", "7q3k9f"])("accepts the typed code %s", (code) => {
    expect(parseScan(code, own)).toEqual({ kind: "code", code: "7Q3K9F" });
  });

  it.each([
    "https://evil.example/i/7Q3K9F7Q3K9F",
    "https://amanah.example.evil.com/i/7Q3K9F7Q3K9F",
    "https://evil.example/s/ada-fabrics",
    "https://amanah.example/u/ada/../../settings",
    "https://amanah.example/settings",
    "javascript:alert(1)",
    "GA6WCXZ4BYDPYZ3XTCQYZ7HVMMX6R5TAG27BHL6OYYAETIDZUI5CHWKM",
    "",
  ])("refuses %j", (value) => expect(parseScan(value, own)).toEqual({ kind: "unknown" }));
});
