import { describe, expect, it } from "vitest";
import { scrub } from "./scrub";

describe("scrub", () => {
  it("hides credentials at any depth", () => {
    const text = JSON.stringify(
      scrub({ accessToken: "abc123", user: { uid: "u1", nested: [{ access_token: "abc123" }] } }),
    );
    expect(text).not.toContain("abc123");
    expect(text).toContain("u1");
  });

  it("keeps error details, including extra fields", () => {
    expect(scrub(Object.assign(new Error("denied"), { code: 7 }))).toEqual({
      name: "Error",
      message: "denied",
      code: 7,
    });
  });

  it("survives values JSON can't hold", () => {
    const loop: Record<string, unknown> = { big: 10n, fn: () => {} };
    loop.self = loop;
    expect(() => JSON.stringify(scrub(loop))).not.toThrow();
  });
});
