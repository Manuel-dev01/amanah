import { afterEach, expect, test, vi } from "vitest";
import { hostUrl, siteUrl } from "@/lib/site";

afterEach(() => vi.unstubAllEnvs());

test("live: links use the Pi address, the API stays on our server", () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.pinet.com/");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "example.vercel.app");
  expect(siteUrl()).toBe("https://example.pinet.com");
  expect(hostUrl()).toBe("https://example.vercel.app");
});

test("local: both use the one configured address", () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3111");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
  expect(siteUrl()).toBe("http://localhost:3111");
  expect(hostUrl()).toBe("http://localhost:3111");
});
