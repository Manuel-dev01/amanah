import "server-only";
import { after } from "next/server";
import { aiConfigured } from "@/lib/ai";
import type { Db } from "@/lib/db";
import { deliverNotifications, notificationsEnabled } from "@/lib/notifications";
import { mediate } from "./mediator";

/** The mediator takes a while; nobody should have to wait for it on their phone. */
export function mediateSoon(db: Db, tradeId: string) {
  if (!aiConfigured()) return;
  after(async () => {
    try {
      const suggested = await mediate(db, tradeId);
      if (suggested && notificationsEnabled()) await deliverNotifications(db);
    } catch (error) {
      // The daily job tries again.
      console.error("[mediator] failed", error);
    }
  });
}
