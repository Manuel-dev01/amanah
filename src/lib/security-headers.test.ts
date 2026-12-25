import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

describe("embed headers", () => {
  const csp = contentSecurityPolicy({ dev: false, piNetwork: "testnet" });

  it("allows exactly the Pi hosts to embed the app", () => {
    expect(csp).toContain("frame-ancestors 'self' https://*.pinet.com https://*.minepi.com;");
  });

  it("lets the Pi SDK reach its API", () => {
    expect(csp).toMatch(/connect-src 'self' https:\/\/socialchain\.app/);
    expect(csp).not.toContain("ws://");
  });

  it("never sends X-Frame-Options", () => {
    const keys = securityHeaders({ dev: false, piNetwork: "testnet" }).map((h) =>
      h.key.toLowerCase(),
    );
    expect(keys).not.toContain("x-frame-options");
  });
});
