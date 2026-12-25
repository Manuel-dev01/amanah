import "server-only";
import { after } from "next/server";
import { and, asc, eq, gt, inArray, isNull, like, or } from "drizzle-orm";
import { createTranslator, hasLocale } from "next-intl";
import { routing, type Locale } from "@/i18n/routing";
import { schema, type Db } from "@/lib/db";
import { normalizeAmount } from "@/lib/money";
import { sendNotifications, type PiNotification } from "@/lib/pi/platform";
import en from "../../messages/en.json";
import hi from "../../messages/hi.json";
import id from "../../messages/id.json";
import ko from "../../messages/ko.json";
import pcm from "../../messages/pcm.json";
import tl from "../../messages/tl.json";
import vi from "../../messages/vi.json";

const { notifications, users } = schema;
const MESSAGES = { en, pcm, vi, id, tl, ko, hi } as Record<Locale, typeof en>;
/** News that is a day late only confuses people. */
const MAX_AGE_MS = 24 * 60 * 60_000;

type Kind = keyof (typeof en)["Notify"];

/** Off unless switched on, so nothing reaches real people by accident. */
export const notificationsEnabled = () =>
  process.env.NOTIFICATIONS_ENABLED === "1" && Boolean(process.env.PI_NETWORK_API_KEY);

/** Sends what's queued once this answer has gone out, not only once a day. */
export function notifySoon(db: Db) {
  if (!notificationsEnabled()) return;
  after(() => deliverNotifications(db).catch((error) => console.error("[notify] not sent", error)));
}

/** Sends what's queued, in each person's language, and marks what Pi accepted. */
export async function deliverNotifications(
  db: Db,
  send: (items: PiNotification[]) => Promise<string[]> = sendNotifications,
  now = new Date(),
): Promise<number> {
  const rows = await db
    .select({ note: notifications, uid: users.piUid, locale: users.locale })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(
      and(
        isNull(notifications.sentAt),
        isNull(users.deletedAt),
        or(
          and(like(notifications.kind, "trade_%"), eq(users.notifyPayments, true)),
          and(like(notifications.kind, "dispute_%"), eq(users.notifyProblems, true)),
        ),
        gt(notifications.createdAt, new Date(now.getTime() - MAX_AGE_MS)),
      ),
    )
    .orderBy(asc(notifications.createdAt))
    .limit(200);
  if (rows.length === 0) return 0;

  // Marked first, so that two runs at once can't send the same thing twice.
  const claimed = await db
    .update(notifications)
    .set({ sentAt: now })
    .where(
      and(
        inArray(
          notifications.id,
          rows.map(({ note }) => note.id),
        ),
        isNull(notifications.sentAt),
      ),
    )
    .returning({ id: notifications.id });
  const mine = new Set(claimed.map(({ id }) => id));
  const queue = rows.filter(({ note }) => mine.has(note.id));
  if (queue.length === 0) return 0;
  const release = async (ids: string[]) => {
    if (ids.length === 0) return;
    await db.update(notifications).set({ sentAt: null }).where(inArray(notifications.id, ids));
  };

  let accepted: Set<string>;
  try {
    accepted = new Set(
      await send(
        queue.map(({ note, uid, locale }) => {
          const lang = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
          const t = createTranslator({
            locale: lang,
            messages: MESSAGES[lang],
            namespace: "Notify",
          });
          const kind = note.kind as Kind;
          return {
            user_uid: uid,
            title: t(`${kind}.title`),
            body: t(`${kind}.body`, {
              amount: note.payload.amount ? normalizeAmount(note.payload.amount) : "",
            }),
            subroute: `/${lang}/trades/${note.payload.tradeId}`,
          };
        }),
      ),
    );
  } catch (error) {
    await release([...mine]);
    throw error;
  }
  const refused = queue.filter((row) => !accepted.has(row.uid)).map((row) => row.note.id);
  await release(refused);
  return queue.length - refused.length;
}
