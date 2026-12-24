/**
 * Runs after each build: says in the build log whether Pi accepts the app's API
 * key, so a wrong one shows up before anyone tries to pay. Asks for a payment
 * that doesn't exist, prints only the outcome, and never stops the build.
 */
const key = process.env.PI_NETWORK_API_KEY;

async function check() {
  if (!key) return "not set, so nobody can connect a wallet";
  if (key !== key.trim()) return "has a space or line break around it. Save it again without";
  const response = await fetch("https://api.minepi.com/v2/payments/amanah-key-check", {
    headers: { authorization: `Key ${key}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401 || response.status === 403) return "REFUSED by Pi";
  if (response.status === 404) return "accepted by Pi";
  return `unclear, Pi answered ${response.status}`;
}

console.log(
  `[pi key] ${await check().catch((error) => `could not be checked (${error?.name ?? "error"})`)}`,
);
