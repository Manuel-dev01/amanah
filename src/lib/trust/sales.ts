import { leafOf } from "./merkle";

/**
 * A record that anyone can count again (docs/SPEC.md, section 7c). Used by the
 * server, which writes the list, and by phones, which check it.
 */
export interface OpenSale {
  /** Made from the trade's ID, so its buyer can find their own answer. */
  key: string;
  /** "2026-12" */
  month: string;
  /** What the buyer said. */
  said: "arrived" | "problem";
  /**
   * The same buyer has the same code, for this seller only. Someone who reported
   * a problem has another one there, so their other sales don't give them away.
   */
  buyer: string;
  /** Whether it adds its buyer to the number, and why not. */
  counts: boolean;
  why: "small" | "returned" | "circle" | "unlinked" | null;
  /** Closed envelope around the payment. Null unless the buyer lets others check it. */
  sealed: string | null;
}

/** What the server hands out for a few sales the phone picked. */
export interface OpenedSale {
  key: string;
  tx: string;
  wallet: string;
  salt: string;
}

/** The phone has every envelope before it picks, so nobody can swap a payment afterwards. */
export const sealOf = ({ tx, wallet, salt }: Omit<OpenedSale, "key">) =>
  leafOf(`${tx}|${wallet}`, salt);

/** `leafOf` with a plain word as its salt is a hash like any other. */
export const keyOf = async (tradeId: string) => (await leafOf(`sale:${tradeId}`, "")).slice(0, 24);

/** The headline, worked out from the list alone. */
export const countBuyers = (sales: readonly OpenSale[]) =>
  new Set(sales.filter(({ counts }) => counts).map(({ buyer }) => buyer)).size;

export const MAX_PICKS = 5;

/** Up to five sales at random, of those that count and can be opened. */
export function pickSales(sales: readonly OpenSale[]): OpenSale[] {
  const left = sales.filter(({ counts, sealed }) => counts && sealed !== null);
  const picked: OpenSale[] = [];
  while (left.length > 0 && picked.length < MAX_PICKS) {
    const [random] = crypto.getRandomValues(new Uint32Array(1));
    picked.push(...left.splice(random % left.length, 1));
  }
  return picked;
}
