import { getDb } from "@/lib/db";
import { checkIntents, watchableIntents } from "@/lib/intents/service";
import { network } from "@/lib/pi/network";

/** Optional: settles payments within seconds even when nobody has the app open. */
async function main() {
  const EVERY_MS = 5000;
  const db = await getDb();
  let stopping = false;
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => (stopping = true));

  console.log(`[watch] ${network.id} at ${network.horizonUrl}`);
  while (!stopping) {
    try {
      const { settled } = await checkIntents(db, await watchableIntents(db));
      for (const trade of settled) console.log(`[watch] settled ${trade.memo} ${trade.amount} Pi`);
    } catch (error) {
      console.error("[watch]", error);
    }
    await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
