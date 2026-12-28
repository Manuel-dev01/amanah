import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { isIntentId } from "@/lib/intents/codes";
import { createIntent } from "@/lib/intents/service";
import { refreshIntent, viewIntent } from "@/lib/intents/view";
import { PI_NETWORK } from "@/lib/pi/network";
import { siteUrl } from "@/lib/site";
import { proofOf } from "@/lib/trust/anchor";
import {
  findPublicUser,
  findUserByUsername,
  publicTrust,
  trustMonths,
  type PublicTrust,
  type TrustMonth,
} from "@/lib/trust/service";
import { ApiError } from "./errors";

/** Shared by the REST API and the MCP server, so the two can't drift apart. */

export const usernameSchema = z
  .string()
  .regex(/^[A-Za-z0-9_.-]{1,60}$/)
  .describe("Pi username, without @");

export const createIntentSchema = z.object({
  seller: usernameSchema,
  amount: z
    .string()
    .regex(/^\d{1,12}(\.\d{1,7})?$/)
    .describe('Amount in Pi as a decimal string, for example "12.5"'),
  item: z.string().max(80).optional().describe("What is being paid for"),
});

export async function getTrust(db: Db, username: string) {
  const user = await findPublicUser(db, username);
  return {
    ...(await publicTrust(db, user)),
    network: PI_NETWORK,
    url: `${siteUrl()}/u/${user.username}`,
  };
}

/** Plain facts an agent can act on. Codes, so they never change with the wording. */
export type ReportSignal =
  | "no_record"
  | "wallet_not_linked"
  | "new_here"
  | "few_buyers"
  | "started_again"
  | "recent_problem"
  | "unanswered_problem"
  | "quiet_lately"
  | "well_known";

const DAY_MS = 86_400_000;

export function signalsOf(
  trust: Pick<
    PublicTrust,
    | "walletLinked"
    | "memberSince"
    | "settledTrades"
    | "independentCounterparties"
    | "problems"
    | "latestProblem"
    | "earlierProblems"
  >,
  months: Pick<TrustMonth, "month">[],
  now = new Date(),
): ReportSignal[] {
  const age = (iso: string) => (now.getTime() - new Date(iso).getTime()) / DAY_MS;
  const signals: ReportSignal[] = [];
  const { latestProblem: problem, independentCounterparties: people } = trust;
  if (trust.settledTrades === 0) signals.push("no_record");
  if (!trust.walletLinked) signals.push("wallet_not_linked");
  if (age(trust.memberSince) < 30) signals.push("new_here");
  if (trust.settledTrades > 0 && people < 3) signals.push("few_buyers");
  if (problem && age(problem.at) < 90) signals.push("recent_problem");
  if (problem?.state === "waiting") signals.push("unanswered_problem");
  if (trust.earlierProblems > 0) signals.push("started_again");
  if (trust.settledTrades > 0 && !months.some(({ month }) => age(`${month}-28`) < 90)) {
    signals.push("quiet_lately");
  }
  if (people >= 10 && !(problem && age(problem.at) < 180)) signals.push("well_known");
  return signals;
}

/** The long version, for an agent about to spend someone's Pi. */
export async function getReport(db: Db, username: string, now = new Date()) {
  const user = await findPublicUser(db, username);
  const [trust, months, proof] = await Promise.all([
    publicTrust(db, user),
    trustMonths(db, user.id, now),
    proofOf(db, user.id),
  ]);
  return {
    signals: signalsOf(trust, months, now),
    trust: { ...trust, network: PI_NETWORK, url: `${siteUrl()}/u/${user.username}` },
    months,
    proof,
    asOf: now.toISOString(),
  };
}

export async function getProof(db: Db, username: string) {
  const user = await findPublicUser(db, username);
  const proof = await proofOf(db, user.id);
  if (!proof) throw new ApiError("not_found", "proof_not_found");
  return proof;
}

export async function createPublicIntent(db: Db, input: z.infer<typeof createIntentSchema>) {
  const seller = await findUserByUsername(db, input.seller);
  if (!seller) throw new ApiError("not_found", "seller_not_found");
  const intent = await createIntent(db, seller, { ...input, via: "api" });
  return publicIntent(await viewIntent(db, intent));
}

export async function getPublicIntent(db: Db, id: string) {
  const intent = isIntentId(id) ? await refreshIntent(db, id) : null;
  if (!intent) throw new ApiError("not_found", "request_not_found");
  return publicIntent(await viewIntent(db, intent));
}

function publicIntent(view: Awaited<ReturnType<typeof viewIntent>>) {
  return {
    id: view.id,
    status: view.status,
    amount: view.amount,
    pay_amount: view.payAmount,
    item: view.item,
    pay_to: view.sellerWallet,
    memo: view.memo,
    expires_at: view.expiresAt,
    pay_url: `${siteUrl()}/i/${view.id}`,
    seller: view.seller,
  };
}
