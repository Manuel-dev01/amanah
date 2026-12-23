import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withCn } from "cn/next";
import { securityHeaders } from "./src/lib/security-headers";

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
        headers: securityHeaders({ dev: process.env.NODE_ENV === "development" }),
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
