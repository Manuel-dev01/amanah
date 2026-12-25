import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { INSIDE_PI_APP_TEXT, insidePiApp } from "@/lib/pi/sdk";
import proxy from "@/proxy";

const PI = "Mozilla/5.0 (Linux; Android 13) PiBrowser/1.12.0";
const OTHER = "Mozilla/5.0 (Linux; Android 13) Chrome/140";

describe("knowing we are inside Pi before React loads", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["Pi Browser", PI, null, true],
    ["Pi Browser, framed by PiNet", PI, "https://amanah2518.pinet.com", true],
    ["the Sandbox", OTHER, "https://sandbox.minepi.com", true],
    ["PiNet in another browser", OTHER, "https://amanah2518.pinet.com", false],
    ["a site that only looks like PiNet", OTHER, "https://notpinet.com", true],
    ["an ordinary tab", OTHER, null, false],
  ])("%s", (_name, userAgent, frame, expected) => {
    const page: Record<string, unknown> = {
      location: { ancestorOrigins: frame ? [frame] : [] },
    };
    page.parent = frame ? {} : page;
    vi.stubGlobal("window", page);
    vi.stubGlobal("navigator", { userAgent });
    vi.stubGlobal("document", { referrer: "" });
    expect(insidePiApp()).toBe(expected);
    expect((0, eval)(INSIDE_PI_APP_TEXT)).toBe(expected);
  });
});

describe("the start page Pi Browser gets", () => {
  const rewrite = (path: string, userAgent: string) => {
    const request = new NextRequest(`https://example.com${path}`, {
      headers: { "user-agent": userAgent, "accept-language": "en" },
    });
    const target = proxy(request).headers.get("x-middleware-rewrite");
    return target ? new URL(target).pathname : null;
  };

  it("is the app, in each language", () => {
    expect(rewrite("/", PI)).toBe("/en/pi-home");
    expect(rewrite("/vi", PI)).toBe("/vi/pi-home");
    expect(rewrite("/id", PI)).toBe("/id/pi-home");
  });

  it("leaves other pages and other browsers alone", () => {
    expect(rewrite("/en/shield", PI)).toBeNull();
    expect(rewrite("/en", OTHER)).toBeNull();
    expect(rewrite("/", OTHER)).toBe("/en");
  });

  it("follows the phone only where the address has no language", () => {
    const visit = (path: string) => {
      const headers = { "user-agent": PI, "accept-language": "vi-VN,vi;q=0.9" };
      return proxy(new NextRequest(`https://example.com${path}`, { headers })).headers;
    };
    const page = (path: string) => new URL(visit(path).get("x-middleware-rewrite")!).pathname;
    expect(page("/")).toBe("/vi/pi-home");
    // English on a Vietnamese phone stays English.
    expect(page("/en")).toBe("/en/pi-home");
    expect(visit("/en/settings").get("location")).toBeNull();
    expect(visit("/i/ABCDEFGHJKLM").get("location")).toBe("https://example.com/vi/i/ABCDEFGHJKLM");
  });
});
