import { asc, eq, ne } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { resolveDispute } from "@/lib/trades/service";

/**
 * Human review of disputes the two people didn't settle themselves.
 *   npm run disputes                         lists what's waiting, oldest first
 *   npm run disputes -- <tradeId> <outcome>  for_opener | against_opener | mutual
 */
const OUTCOMES = ["for_opener", "against_opener", "mutual"] as const;

async function main() {
  const db = await getDb();
  const [tradeId, outcome] = process.argv.slice(2);
  if (!tradeId) {
    const waiting = await db
      .select()
      .from(schema.disputes)
      .where(ne(schema.disputes.status, "resolved"))
      .orderBy(asc(schema.disputes.createdAt));
    for (const d of waiting) {
      console.log(
        `\nTrade ${d.tradeId} (${d.status}, opened ${d.createdAt.toISOString()})\nOpener: ${d.openerStatement}\nOther: ${d.responderStatement ?? "(no answer yet)"}\nSuggested: ${d.proposal ?? "none"}\n${d.aiSummary?.en ?? ""}`,
      );
    }
    console.log(`\n${waiting.length} waiting`);
    return;
  }
  const chosen = OUTCOMES.find((o) => o === outcome);
  if (!chosen) throw new Error(`Outcome must be one of: ${OUTCOMES.join(", ")}`);
  const [dispute] = await db
    .select()
    .from(schema.disputes)
    .where(eq(schema.disputes.tradeId, tradeId));
  if (!dispute) throw new Error("No dispute on that trade");
  await resolveDispute(db, tradeId, chosen);
  console.log("Resolved.");
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
