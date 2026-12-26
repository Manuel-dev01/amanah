import "server-only";
import { Address, Operation, xdr, type Keypair } from "@stellar/stellar-sdk";
import { eq, inArray, isNull, and, sql } from "drizzle-orm";
import { z } from "zod";
import { devPersonasEnabled } from "@/lib/auth/dev-persona";
import { readContract, sendOperation } from "@/lib/chain/soroban";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { network as currentNetwork, type NetworkConfig } from "@/lib/pi/network";
import { PRICES, type Renewal, type RenewalPlan } from "./terms";

/**
 * Pro that renews by itself, through Pi's subscription contract (PiRC2). The
 * person approves a few months at most in their own wallet, can stop any time,
 * and the contract, not Amanah, limits what can be taken. Testnet only: Pi will
 * replace this contract before Mainnet.
 */
const { users, proRenewals } = schema;

/** Pi's contract, version 1. */
export const SUBSCRIPTIONS = "CCUF75B6W3HRJTJD6O7OXNI72HGJ7DERZ5MUNOMFMSK23ME5GUIKPFYV";
const DAY = 86_400;
const APPROVAL_SECONDS = 180 * DAY;
const STROOPS = 10_000_000;
/** Renewals are collected once a day, so the last one may be a day late. */
const GRACE_MS = 36 * 3_600_000;
const paidUntil = (row: { autoRenew: boolean; endsAt: Date }) =>
  new Date(row.endsAt.getTime() + (row.autoRenew ? GRACE_MS : 0));

const whole = z.union([z.bigint(), z.number()]).transform(String);
const seconds = z.union([z.bigint(), z.number()]).transform(Number);
const serviceSchema = z.object({
  service_id: whole,
  price: z.bigint(),
  period_secs: seconds,
  trial_period_secs: seconds,
  is_active: z.boolean(),
});
const subscriptionSchema = z.object({
  sub_id: whole,
  service_id: whole,
  subscriber: z.string(),
  price: z.bigint(),
  auto_renew: z.boolean(),
  service_end_ts: seconds,
  trial_end_ts: seconds,
  created_at: seconds,
});
export type Service = z.input<typeof serviceSchema>;
type Subscription = z.output<typeof subscriptionSchema>;

const address = (value: string) => new Address(value).toScVal();
const u64 = (value: string) => xdr.ScVal.scvU64(BigInt(value));

/** Our monthly plan at today's price, if one is registered. The newest wins. */
export function choosePlan(services: unknown[]): RenewalPlan | null {
  const plan = services
    .map((service) => serviceSchema.parse(service))
    .filter(
      (service) =>
        service.is_active &&
        service.price === BigInt(Math.round(PRICES.pro_month * STROOPS)) &&
        // "Every month" is what people are told, so nothing shorter or longer.
        service.period_secs >= 28 * DAY &&
        service.period_secs <= 31 * DAY,
    )
    .at(-1);
  if (!plan) return null;
  const months = Math.floor((APPROVAL_SECONDS - 1 - plan.trial_period_secs) / plan.period_secs);
  return { serviceId: plan.service_id, months: Math.max(1, months) };
}

const REMEMBER_MS = 10 * 60_000;
let remembered: { plan: RenewalPlan | null; until: number } | null = null;

/** Null while Pi's contract can't be reached: paying month by month still works. */
export async function renewalPlan(
  net: NetworkConfig = currentNetwork,
): Promise<RenewalPlan | null> {
  if (!net.rpcUrl) return null;
  if (devPersonasEnabled()) return { serviceId: "0", months: 5 };
  if (!net.appWallet) return null;
  if (remembered && remembered.until > Date.now()) return remembered.plan;
  try {
    const services = await readContract(
      SUBSCRIPTIONS,
      "get_merchant_services",
      [address(net.appWallet)],
      net,
    );
    remembered = { plan: choosePlan(services as unknown[]), until: Date.now() + REMEMBER_MS };
    return remembered.plan;
  } catch (error) {
    console.warn("[renewal] can't read the plan", error);
    return null;
  }
}

/** Keeps what the contract says, and gives the days that were paid for. */
export async function keepRenewal(
  db: Db,
  userId: string,
  sub: Subscription,
  monthsLeft: number,
  now: Date,
  extended = false,
) {
  const endsAt = new Date(sub.service_end_ts * 1000);
  const approvedAt = extended ? now : new Date(sub.created_at * 1000);
  const approvedUntil = new Date(approvedAt.getTime() + (APPROVAL_SECONDS - 1) * 1000);
  await db.transaction(async (tx) => {
    const [person] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .for("update");
    if (!person) return;
    const [before] = await tx.select().from(proRenewals).where(eq(proRenewals.userId, userId));
    const row = {
      wallet: sub.subscriber,
      subId: sub.sub_id,
      autoRenew: sub.auto_renew,
      endsAt,
      monthsLeft,
      // Pi's contract doesn't say when an approval was last renewed, so we do.
      approvedUntil:
        !extended && before?.subId === sub.sub_id && before.approvedUntil > approvedUntil
          ? before.approvedUntil
          : approvedUntil,
      checkedAt: now,
    };
    await tx
      .insert(proRenewals)
      .values({ userId, ...row })
      .onConflictDoUpdate({ target: proRenewals.userId, set: row });
    await tx
      .update(users)
      .set({
        proUntil: sql`greatest(${users.proUntil}, ${paidUntil(row).toISOString()}::timestamptz)`,
      })
      .where(eq(users.id, userId));
  });
}

type Read = (method: string, args: xdr.ScVal[]) => Promise<unknown>;
const read: Read = (method, args) => readContract(SUBSCRIPTIONS, method, args);

async function monthsLeftOf(sub: Subscription, ask: Read): Promise<number> {
  if (!sub.auto_renew) return 0;
  const reserved = z.bigint().parse(await ask("get_sub_reservation", [u64(sub.sub_id)]));
  return Number(reserved / sub.price);
}

/**
 * Asks the blockchain about someone's subscription. Only ever for the wallet
 * they proved is theirs, because the contract answers for anybody's.
 */
export async function refreshRenewal(
  db: Db,
  user: User,
  {
    extended = false,
    now = new Date(),
    ask = read,
    plan = undefined as RenewalPlan | null | undefined,
  } = {},
) {
  const current = plan === undefined ? await renewalPlan() : plan;
  if (!current) return;
  // Changing wallet doesn't move a subscription: the old wallet keeps paying.
  const [kept] = await db.select().from(proRenewals).where(eq(proRenewals.userId, user.id));
  const wallets = new Set([kept?.wallet, user.walletAddress].filter((w) => typeof w === "string"));
  const subs: Subscription[] = [];
  for (const wallet of wallets) {
    const answer = await ask("get_subscriber_subs", [address(wallet)]);
    subs.push(
      ...z
        .array(subscriptionSchema)
        .parse(answer)
        .filter((sub) => sub.service_id === current.serviceId && sub.subscriber === wallet),
    );
  }
  const found = subs
    .sort(
      (a, b) => Number(a.auto_renew) - Number(b.auto_renew) || a.service_end_ts - b.service_end_ts,
    )
    .at(-1);
  if (found) await keepRenewal(db, user.id, found, await monthsLeftOf(found, ask), now, extended);
}

export async function renewalOf(db: Db, user: User, now = new Date()): Promise<Renewal | null> {
  const [row] = await db.select().from(proRenewals).where(eq(proRenewals.userId, user.id));
  if (!row || paidUntil(row) <= now) return null;
  return {
    subId: row.subId,
    wallet: row.wallet,
    on: row.autoRenew,
    endsAt: row.endsAt.toISOString(),
    monthsLeft: row.monthsLeft,
    // The next month can't be paid without another approval.
    needsApproval: row.autoRenew && (row.monthsLeft < 1 || row.approvedUntil <= row.endsAt),
  };
}

const BATCH = 20;
const resultSchema = z.object({ charged: z.number(), failed: z.number(), total: z.number() });

/** Collects every month that is due, then brings everybody's Pro up to date. */
export async function collectRenewals(db: Db, signer: Keypair | null, now = new Date()) {
  const net = currentNetwork;
  const plan = devPersonasEnabled() ? null : await renewalPlan();
  if (!signer || !plan || !net.appWallet) return { charged: 0, failed: 0, active: 0 };
  const merchant = address(net.appWallet);
  let charged = 0;
  let failed = 0;
  let stopped: unknown = null;
  for (let offset = 0, total = 1; offset < total; offset += BATCH) {
    const args = [merchant, u64(plan.serviceId), xdr.ScVal.scvU32(offset), xdr.ScVal.scvU32(BATCH)];
    // Looking first is free. Most days nothing is due, so nothing is sent.
    const preview = resultSchema.parse(await read("process", args));
    total = preview.total;
    if (preview.charged + preview.failed === 0) continue;
    try {
      const { value } = await sendOperation(
        signer,
        Operation.invokeContractFunction({ contract: SUBSCRIPTIONS, function: "process", args }),
      );
      const done = resultSchema.parse(value);
      charged += done.charged;
      failed += done.failed;
    } catch (error) {
      // It may still arrive, so nothing more is sent today. Whoever already paid
      // is brought up to date below all the same.
      stopped = error;
      break;
    }
  }

  const subs = z
    .array(subscriptionSchema)
    .parse(await read("get_merchant_subs", [merchant, u64(plan.serviceId)]))
    .filter((sub) => sub.service_end_ts * 1000 > now.getTime());
  if (subs.length === 0) {
    if (stopped) throw stopped;
    return { charged, failed, active: 0 };
  }
  const people = await db
    .select({ id: users.id, wallet: users.walletAddress })
    .from(users)
    .where(
      inArray(
        users.walletAddress,
        subs.map((sub) => sub.subscriber),
      ),
    );
  // Someone who moved to another wallet still pays from the one they started with.
  const before = await db
    .select({ id: proRenewals.userId, subId: proRenewals.subId })
    .from(proRenewals)
    .where(
      inArray(
        proRenewals.subId,
        subs.map((sub) => sub.sub_id),
      ),
    );
  const owners = new Map(people.map((person) => [person.wallet, person.id]));
  const starters = new Map(before.map((row) => [row.subId, row.id]));
  for (const sub of subs) {
    const owner = starters.get(sub.sub_id) ?? owners.get(sub.subscriber);
    if (!owner) continue;
    try {
      await keepRenewal(db, owner, sub, await monthsLeftOf(sub, read), now);
    } catch (error) {
      console.error(`[renewal] could not bring ${sub.sub_id} up to date`, error);
      stopped ??= error;
    }
  }
  if (stopped) throw stopped;
  return { charged, failed, active: subs.length };
}
