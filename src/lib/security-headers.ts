/**
 * Headers that let the Pi Sandbox, Pi Browser and PiNet embed the app
 * (research/pi-agents.md, "Sandbox vs Pi Browser").
 *
 * X-Frame-Options must never be sent: it cannot express these origins and
 * would block the embed. `frame-ancestors` is the control instead.
 */
export const FRAME_ANCESTORS = ["'self'", "https://*.pinet.com", "https://*.minepi.com"];

export const CONNECT_SRC = [
  "'self'",
  // Pi SDK API calls. The host app hands the SDK its API origin at runtime;
  // Pi's docs name socialchain.app and the Platform API is api.minepi.com.
  "https://socialchain.app",
  "https://api.minepi.com",
  // Pi.SmartContract simulates and polls against Testnet RPC from the browser.
  "https://rpc.testnet.minepi.com",
];

export function contentSecurityPolicy({ dev }: { dev: boolean }): string {
  const connect = dev ? [...CONNECT_SRC, "ws://localhost:*", "ws://127.0.0.1:*"] : CONNECT_SRC;
  return [
    `frame-ancestors ${FRAME_ANCESTORS.join(" ")}`,
    `connect-src ${connect.join(" ")}`,
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; ");
}

export function securityHeaders({ dev }: { dev: boolean }) {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy({ dev }) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  ];
}
