import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

/** How many people came back, by the day they first opened Amanah: npm run retention */
async function main() {
  const db = await getDb();
  const result = await db.execute(sql`
    with firsts as (select user_id, min(day) as first from visits group by user_id)
    select first::text as first_day,
      count(distinct f.user_id)::int as people,
      count(distinct v.user_id) filter (where v.day = f.first + 1)::int as day_1,
      count(distinct v.user_id) filter (where v.day = f.first + 7)::int as day_7,
      count(distinct v.user_id) filter (where v.day between f.first + 1 and f.first + 7)::int
        as within_a_week
    from firsts f join visits v using (user_id)
    group by first order by first`);
  if (result.rows.length === 0) return console.log("Nobody has opened Amanah yet.");
  console.table(result.rows);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
