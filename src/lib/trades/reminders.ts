import "server-only";
import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { PI_NETWORK } from "@/lib/pi/network";

/** Days after paying on which a silent buyer is asked again. Never more often. */
export const REMIND_AFTER_DAYS = [3, 10] as const;
/** After this it's too late to help anyone. */
const GIVE_UP_DAYS = 30;

/**
 * "Did it arrive?", for buyers who haven't said. At most twice for each sale,
 * and never to someone who switched payment news off.
 */
export async function remindBuyers(db: Db, now = new Date()): Promise<number> {
  const at = now.toISOString();
  const [first, second] = REMIND_AFTER_DAYS;
  const { rows } = await db.execute(sql`
    insert into notifications (user_id, kind, payload)
    select t.buyer_id, 'trade_did_it_arrive', jsonb_build_object('tradeId', t.id, 'amount', t.amount::text)
    from trades t
    join users b on b.id = t.buyer_id and b.deleted_at is null and b.notify_payments
    join users s on s.id = t.seller_id and s.deleted_at is null and not s.is_team
    left join lateral (
      select count(*)::int as sent, max(n.created_at) as last
      from notifications n
      where n.user_id = t.buyer_id and n.kind = 'trade_did_it_arrive'
        and n.payload->>'tradeId' = t.id::text
    ) before on true
    where t.network = ${PI_NETWORK} and t.buyer_id <> t.seller_id
      and t.settled_at > ${at}::timestamptz - make_interval(days => ${GIVE_UP_DAYS}::int)
      and (
        (before.sent = 0 and t.settled_at <= ${at}::timestamptz - make_interval(days => ${first}::int))
        or (before.sent = 1 and t.settled_at <= ${at}::timestamptz - make_interval(days => ${second}::int)
          and before.last <= ${at}::timestamptz - make_interval(days => ${second - first}::int))
      )
      and not exists (select 1 from ratings r where r.trade_id = t.id and r.rater_id = t.buyer_id)
      and not exists (select 1 from disputes d where d.trade_id = t.id)
    returning id`);
  return rows.length;
}
