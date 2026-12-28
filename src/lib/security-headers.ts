import { NETWORKS, type PiNetwork } from "./pi/network";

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
];

interface Options {
  dev: boolean;
  piNetwork: PiNetwork;
}

export function contentSecurityPolicy({ dev, piNetwork }: Options): string {
  // Pi.SmartContract simulates and polls from the browser, where contracts exist.
  const { rpcUrl, horizonUrl } = NETWORKS[piNetwork];
  const connect = [
    ...CONNECT_SRC,
    // Readers look payments up themselves, at Pi and not with us.
    horizonUrl,
    ...(rpcUrl ? [rpcUrl] : []),
    ...(dev ? ["ws://localhost:*", "ws://127.0.0.1:*"] : []),
  ];
  return [
    `frame-ancestors ${FRAME_ANCESTORS.join(" ")}`,
    `connect-src ${connect.join(" ")}`,
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; ");
}

export function securityHeaders(options: Options) {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  ];
}
