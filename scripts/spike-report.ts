import { desc } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/** Prints saved spike results, newest first: npm run spikes:report */
async function main() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.spikeLogs)
    .orderBy(desc(schema.spikeLogs.createdAt))
    .limit(200);
  for (const row of rows) {
    console.log(
      `\n${row.createdAt.toISOString()} run ${row.runId} ${row.network} ${row.spike} | ${row.step} | ${row.outcome} | ${row.durationMs} ms\n${row.device}\n${JSON.stringify(row.detail, null, 2)}`,
    );
  }
  console.log(`\n${rows.length} results`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
