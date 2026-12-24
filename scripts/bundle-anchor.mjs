/**
 * Copies the built contract into the app, which puts it on the blockchain the
 * first time it saves a fingerprint. After changing contracts/trust-anchor:
 *   cd contracts/trust-anchor && cargo build --release --target wasm32v1-none
 *   npm run contract:bundle
 * A changed contract also needs a new SALT in src/lib/trust/anchor.ts.
 */
import { readFileSync, writeFileSync } from "node:fs";

const built = "contracts/trust-anchor/target/wasm32v1-none/release/trust_anchor.wasm";
const wasm = readFileSync(built);
writeFileSync(
  "src/lib/trust/anchor-wasm.ts",
  `/** Built from contracts/trust-anchor by scripts/bundle-anchor.mjs. Don't edit. */\nexport const ANCHOR_WASM =\n  "${wasm.toString("base64")}";\n`,
);
console.log(`${wasm.length} bytes bundled`);
