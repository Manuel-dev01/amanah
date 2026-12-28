import { toStroops } from "@/lib/money";
import type { Trail } from "@/lib/db/schema";
import type { ChainPayment, History } from "./horizon";

/**
 * Did the Pi go back? Someone can pay themselves through a second account and
 * then return the Pi outside Amanah, where our own trades don't show it. The
 * blockchain does. Before a sale counts we look for the same Pi coming to the
 * buyer from the seller, straight or through one wallet between them.
 *
 * It can't catch everything: Pi that goes through an exchange, through several
 * wallets or in small parts gets past it.
 */
const DAY_MS = 86_400_000;
/** How long before and after the sale we look. */
export const TRAIL_DAYS = 30;
/** Most people get Pi from fewer than this many others in two months. */
const MAX_BETWEEN = 10;
/** A fee or a little less than all of it doesn't make it another payment. */
const SHARE = 75n;

export interface Sale {
  buyerWallet: string;
  sellerWallet: string;
  amount: string;
  settledAt: Date;
}

/** All of it, give or take the uneven extra: a seller who got 10.0092 may send back 10. */
export const isWholeSum = (amount: string, paid: string) => atLeast(amount, paid, 99n);

type Read = (wallet: string, since: Date) => Promise<History>;

const atLeast = (amount: string, asked: string, share = SHARE) =>
  toStroops(amount) * 100n >= toStroops(asked) * share;
const similar = (a: string, b: string) => atLeast(a, b) && atLeast(b, a);

/** `read` throws when Pi's server doesn't answer, so the sale is looked at again later. */
export async function followTrail(
  sale: Sale,
  read: Read,
): Promise<{
  trail: Trail;
  txHash: string | null;
  /** Straight from the seller after the sale: they gave it back. */
  givenBack?: ChainPayment;
}> {
  const { buyerWallet, sellerWallet, amount } = sale;
  const since = new Date(sale.settledAt.getTime() - TRAIL_DAYS * DAY_MS);
  const until = sale.settledAt.getTime() + TRAIL_DAYS * DAY_MS;
  const inWindow = ({ createdAt }: { createdAt: Date }) =>
    createdAt >= since && createdAt.getTime() <= until;

  const buyer = await read(buyerWallet, since);
  const came = buyer.payments.filter(inWindow);
  // Straight from the seller, any larger sum covers the sale as well.
  const straight = came.find((p) => p.from === sellerWallet && atLeast(p.amount, amount));
  if (straight) {
    const after = straight.createdAt > sale.settledAt && isWholeSum(straight.amount, amount);
    return {
      trail: "returned",
      txHash: straight.txHash,
      ...(after && { givenBack: straight }),
    };
  }

  const between = new Map(
    came
      .filter((p) => p.from !== sellerWallet && p.from !== buyerWallet && similar(p.amount, amount))
      .map((p) => [p.from, p]),
  );
  for (const [wallet, passedOn] of [...between].slice(0, MAX_BETWEEN)) {
    const middle = await read(wallet, since);
    // An exchange or a shop. The same sum from many people says nothing.
    if (!middle.complete) continue;
    const got = middle.payments.find(
      (p) =>
        inWindow(p) &&
        p.from === sellerWallet &&
        similar(p.amount, amount) &&
        p.createdAt <= passedOn.createdAt,
    );
    if (got) return { trail: "returned", txHash: passedOn.txHash };
  }
  return { trail: buyer.complete ? "clear" : "busy", txHash: null };
}
