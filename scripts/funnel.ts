import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { PI_NETWORK } from "@/lib/pi/network";

/** Below this a percentage says more than we know. */
const ENOUGH = 30;

/**
 * How far people get, without the team: npm run funnel. Counts people, not
 * accounts or clicks, and prints no names.
 */
async function main() {
  const db = await getDb();
  const { rows } = await db.execute(sql`
    with people as (
      select id, wallet_address, payout_address, record_public_at from users
      where deleted_at is null and not is_team
    ),
    sales as (
      select t.* , exists (
        select 1 from ratings r where r.trade_id = t.id and r.rater_id = t.buyer_id
      ) as answered
      from trades t join people s on s.id = t.seller_id
      join people b on b.id = t.buyer_id
      where t.network = ${PI_NETWORK} and t.buyer_id <> t.seller_id
    ),
    days as (select user_id, count(*) as n from visits group by user_id)
    select
      (select count(*) from people)::int as signed_in,
      (select count(*) from people p join days d on d.user_id = p.id where d.n > 1)::int as came_back,
      (select count(*) from people where wallet_address is not null or payout_address is not null)::int as added_wallet,
      (select count(distinct i.seller_id) from intents i join people p on p.id = i.seller_id
        where i.network = ${PI_NETWORK})::int as asked_for_pi,
      (select count(distinct seller_id) from sales)::int as got_paid,
      (select count(distinct seller_id) from sales where answered)::int as got_an_answer,
      (select count(*) from (
        select seller_id from sales where answered group by seller_id having count(distinct buyer_id) > 1
      ) more)::int as second_buyer,
      (select count(distinct buyer_id) from sales)::int as paid_someone,
      (select count(distinct buyer_id) from sales where answered)::int as said_how_it_went,
      (select count(*) from people where record_public_at is not null)::int as public_record,
      (select count(*) from sales)::int as sales,
      (select count(*) from sales where answered)::int as answered_sales`);
  const n = rows[0] as Record<string, number>;
  const line = (label: string, count: number, of?: number) => {
    const share = of && of >= ENOUGH ? `  (${Math.round((100 * count) / of)}%)` : "";
    console.log(`${String(count).padStart(6)}  ${label}${share}`);
  };
  console.log(`Amanah on ${PI_NETWORK}, without the team\n`);
  line("people signed in", n.signed_in);
  line("came back on another day", n.came_back, n.signed_in);
  console.log("\nSellers");
  line("added a wallet", n.added_wallet, n.signed_in);
  line("asked for Pi", n.asked_for_pi, n.added_wallet);
  line("got paid", n.got_paid, n.asked_for_pi);
  line("heard how it went", n.got_an_answer, n.got_paid);
  line("have a second buyer", n.second_buyer, n.got_an_answer);
  line("made their record public", n.public_record, n.signed_in);
  console.log("\nBuyers");
  line("paid someone", n.paid_someone, n.signed_in);
  line("said how it went", n.said_how_it_went, n.paid_someone);
  console.log("\nSales");
  line("between two people", n.sales);
  line("answered by the buyer", n.answered_sales, n.sales);
  if (n.signed_in < ENOUGH) console.log(`\nToo few people for percentages (under ${ENOUGH}).`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
