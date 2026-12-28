import "server-only";
import { z } from "zod";
import { network as currentNetwork, type NetworkConfig } from "@/lib/pi/network";

/** An incoming native Pi payment, with the memo from its transaction. */
export interface ChainPayment {
  id: string;
  txHash: string;
  from: string;
  to: string;
  amount: string;
  memo: string | null;
  ledger: number | null;
  createdAt: Date;
}

export class HorizonError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HorizonError";
  }
}

const transactionSchema = z.object({
  memo_type: z.string().optional(),
  memo: z.string().optional(),
  ledger: z.number().optional(),
  successful: z.boolean().optional(),
});

const recordSchema = z.object({
  id: z.string(),
  type: z.string(),
  transaction_successful: z.boolean().optional(),
  transaction_hash: z.string(),
  created_at: z.string(),
  asset_type: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  amount: z.string().optional(),
  // create_account: how a payment to a not-yet-active wallet appears.
  funder: z.string().optional(),
  account: z.string().optional(),
  starting_balance: z.string().optional(),
  transaction: transactionSchema.optional(),
});

const pageSchema = z.object({
  _links: z.object({ next: z.object({ href: z.string() }).optional() }).optional(),
  _embedded: z.object({ records: z.array(z.unknown()) }),
});

async function horizonGet(url: string, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) {
    throw new HorizonError(response.status, `Horizon ${response.status} for ${url}`);
  }
  return response.json();
}

/** Returns null for anything that isn't a successful native payment into `account`. */
export function parsePayment(raw: unknown, account: string): ChainPayment | null {
  const parsed = recordSchema.safeParse(raw);
  if (!parsed.success) return null;
  const record = parsed.data;
  if (record.transaction_successful === false || record.transaction?.successful === false) {
    return null;
  }

  let from: string | undefined;
  let to: string | undefined;
  let amount: string | undefined;
  if (record.type === "payment" && record.asset_type === "native") {
    ({ from, to, amount } = record);
  } else if (record.type === "create_account") {
    from = record.funder;
    to = record.account;
    amount = record.starting_balance;
  }
  if (!from || !to || !amount || to !== account) return null;

  return {
    id: record.id,
    txHash: record.transaction_hash,
    from,
    to,
    amount,
    memo: record.transaction?.memo_type === "text" ? (record.transaction.memo ?? null) : null,
    ledger: record.transaction?.ledger ?? null,
    createdAt: new Date(record.created_at),
  };
}

const PAGE_SIZE = 100;
const MAX_PAGES = 5;

export interface History {
  payments: ChainPayment[];
  /** False when the wallet was too busy to look all the way back. */
  complete: boolean;
}

/** Incoming payments to `account` since a moment, newest first. */
export async function readHistory(
  account: string,
  since: Date,
  {
    net = currentNetwork,
    pageSize = PAGE_SIZE,
    pages = MAX_PAGES,
  }: { net?: NetworkConfig; pageSize?: number; pages?: number } = {},
): Promise<History> {
  const found: ChainPayment[] = [];
  const all: History = { payments: found, complete: true };
  let url: string | undefined =
    `${net.horizonUrl}/accounts/${encodeURIComponent(account)}/payments` +
    `?order=desc&limit=${pageSize}&join=transactions`;

  for (let page = 0; url && page < pages; page++) {
    let body;
    try {
      body = pageSchema.parse(await horizonGet(url));
    } catch (error) {
      // A wallet that was never activated has no history yet.
      if (error instanceof HorizonError && error.status === 404) return all;
      throw error;
    }
    const records = body._embedded.records;
    for (const raw of records) {
      const createdAt = z.object({ created_at: z.string() }).safeParse(raw);
      if (createdAt.success && new Date(createdAt.data.created_at) < since) return all;
      const payment = parsePayment(raw, account);
      if (payment) found.push(payment);
    }
    if (records.length < pageSize) return all;
    url = body._links?.next?.href;
    if (url && !url.startsWith(net.horizonUrl)) break;
  }
  return { payments: found, complete: false };
}

/**
 * The payments alone. Stateless on purpose: with no stored cursor, a missed run
 * can never lose a payment.
 */
export async function incomingPaymentsSince(
  account: string,
  since: Date,
  net: NetworkConfig = currentNetwork,
): Promise<ChainPayment[]> {
  return (await readHistory(account, since, { net })).payments;
}

/** When a wallet first appeared on-chain, or null if it never has. */
export async function walletFirstSeen(
  account: string,
  net: NetworkConfig = currentNetwork,
): Promise<Date | null> {
  try {
    const body = pageSchema.parse(
      await horizonGet(
        `${net.horizonUrl}/accounts/${encodeURIComponent(account)}/transactions?order=asc&limit=1`,
      ),
    );
    const first = z.object({ created_at: z.string() }).safeParse(body._embedded.records[0]);
    return first.success ? new Date(first.data.created_at) : null;
  } catch (error) {
    if (error instanceof HorizonError && error.status === 404) return null;
    throw error;
  }
}

export async function loadSequence(
  account: string,
  net: NetworkConfig = currentNetwork,
): Promise<string> {
  const body = await horizonGet(`${net.horizonUrl}/accounts/${encodeURIComponent(account)}`);
  return z.object({ sequence: z.string() }).parse(body).sequence;
}

/** The network's current base fee in stroops (0.01 Pi on both networks today). */
export async function baseFee(net: NetworkConfig = currentNetwork): Promise<string> {
  const body = await horizonGet(`${net.horizonUrl}/fee_stats`);
  return z.object({ last_ledger_base_fee: z.string() }).parse(body).last_ledger_base_fee;
}

export async function findTransaction(hash: string, net: NetworkConfig = currentNetwork) {
  try {
    const body = await horizonGet(`${net.horizonUrl}/transactions/${encodeURIComponent(hash)}`);
    return z
      .object({
        hash: z.string(),
        successful: z.boolean(),
        ledger: z.number(),
        created_at: z.string(),
        memo: z.string().optional(),
      })
      .parse(body);
  } catch (error) {
    if (error instanceof HorizonError && error.status === 404) return null;
    throw error;
  }
}
