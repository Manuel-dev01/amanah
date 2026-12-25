import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withCn } from "cn/next";
import { PI_NETWORK } from "./src/lib/pi/network";
import { securityHeaders } from "./src/lib/security-headers";

// Left out it means Testnet, which a second site for Mainnet must never do quietly.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
if (host && host !== "getamanah.vercel.app") {
  for (const name of ["NEXT_PUBLIC_PI_NETWORK", "NEXT_PUBLIC_SITE_URL", "PI_APP_ID"]) {
    if (!process.env[name]) throw new Error(`${name} must be set for ${host}`);
  }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // PGlite ships WASM that must be loaded from disk, not bundled. It is only
  // used in local development and tests.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          dev: process.env.NODE_ENV === "development",
          piNetwork: PI_NETWORK,
        }),
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin({
  requestConfig: "./src/i18n/request.ts",
  experimental: {
    // Parses messages at build time, so phones don't download the parser (25 KB).
    messages: {
      path: "./messages",
      format: "json",
      locales: "infer",
      sourceLocale: "en",
      precompile: true,
    },
  },
});

// Ships class-merging rules only for the classes we use, not all of Tailwind.
export default withCn(withNextIntl(nextConfig), { out: "src/lib/cn-tables.mjs" });
