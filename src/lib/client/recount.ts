import { network } from "@/lib/pi/network";
import type { SalesList } from "@/lib/trust/open-sales";
import {
  countBuyers,
  keyOf,
  pickSales,
  sealOf,
  type OpenedSale,
  type OpenSale,
} from "@/lib/trust/sales";

/**
 * Counts a record again on the reader's own phone, and looks a few of its
 * payments up at Pi. Our server only hands over the list. Everything that
 * matters is worked out here.
 */
async function ask<T>(username: string, open?: string[]): Promise<T> {
  const query = open ? `?open=${open.join(",")}` : "";
  const response = await fetch(`/api/v1/sales/${encodeURIComponent(username)}${query}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Sales ${response.status}`);
  return (await response.json()) as T;
}

export const salesOf = (username: string) => ask<SalesList>(username);

/** Whether a buyer's own answer is in the list, as they gave it. */
export async function findMine(username: string, tradeId: string): Promise<boolean> {
  const [{ sales }, key] = await Promise.all([salesOf(username), keyOf(tradeId)]);
  return sales.some((sale) => sale.key === key && sale.said === "arrived");
}

/** The wallets behind one opened sale, or null when Pi knows no such payment. */
export async function lookUp(
  sale: OpenSale,
  opened: OpenedSale | undefined,
): Promise<{ from: string; to: string; tx: string } | null> {
  if (!opened || (await sealOf(opened)) !== sale.sealed) return null;
  const { tx, wallet } = opened;
  const response = await fetch(
    `${network.horizonUrl}/transactions/${encodeURIComponent(tx)}/payments?limit=50`,
    { signal: AbortSignal.timeout(15_000) },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Pi's server ${response.status}`);
  const { _embedded: page } = (await response.json()) as {
    _embedded: { records: Record<string, unknown>[] };
  };
  const payment = page.records.find(
    (one) =>
      one.type === "payment" &&
      one.asset_type === "native" &&
      one.to === wallet &&
      one.from !== wallet &&
      one.transaction_successful === true &&
      String(one.created_at).startsWith(sale.month),
  );
  return payment ? { from: String(payment.from), to: wallet, tx } : null;
}

export interface Recount {
  /** Different buyers, counted here. */
  buyers: number;
  /** The same as our server says. */
  agrees: boolean;
  /** How many sales can be opened. */
  canOpen: number;
  picked: OpenSale[];
}

export async function recount(username: string): Promise<Recount> {
  const { buyers: said, sales } = await salesOf(username);
  const buyers = countBuyers(sales);
  return {
    buyers,
    agrees: buyers === said,
    canOpen: sales.filter(({ counts, sealed }) => counts && sealed !== null).length,
    picked: pickSales(sales),
  };
}

export async function openThem(username: string, picked: OpenSale[]) {
  const { opened } = await ask<{ opened: OpenedSale[] }>(
    username,
    picked.map(({ key }) => key),
  );
  return new Map(opened.map((one) => [one.key, one]));
}
