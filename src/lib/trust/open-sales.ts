import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { ApiError } from "@/lib/api/errors";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { PI_NETWORK } from "@/lib/pi/network";
import { GONE } from "@/lib/users/gone";
import { leafOf } from "./merkle";
import { keyOf, sealOf, type OpenedSale, type OpenSale } from "./sales";
import { calculateTrust, findPublicUser, recomputeTrust } from "./service";

const { trades, intents, trustScores } = schema;

/** Public, and its owner lets people check it. Both are off until they say so. */
async function checkable(db: Db, username: string): Promise<User> {
  const user = await findPublicUser(db, username);
  if (!user.checkableAt) throw new ApiError("forbidden", "record_not_checkable");
  return user;
}

const salesToCheck = (db: Db, sellerId: string, ids?: string[]) =>
  db
    .select({ trade: trades, wallet: intents.sellerWallet })
    .from(trades)
    .innerJoin(intents, eq(intents.id, trades.intentId))
    .where(
      and(
        eq(trades.sellerId, sellerId),
        eq(trades.network, PI_NETWORK),
        ids ? and(inArray(trades.id, ids), isNotNull(trades.checkSalt)) : undefined,
      ),
    );

export interface SalesList {
  username: string;
  /** What the record says. */
  buyers: number;
  sales: OpenSale[];
}

/** Every sale on a record, without who, when exactly or how much. */
export async function openSales(db: Db, username: string, now = new Date()): Promise<SalesList> {
  const seller = await checkable(db, username);
  const [result, rows] = await Promise.all([
    calculateTrust(db, seller.id, now),
    salesToCheck(db, seller.id),
  ]);
  const [stored] = await db
    .select({ buyers: trustScores.independentCounterparties })
    .from(trustScores)
    .where(eq(trustScores.userId, seller.id));
  // The page is redone after each answer and once a day. This keeps the two alike.
  if (stored?.buyers !== result.independentCounterparties) await recomputeTrust(db, seller.id, now);

  const byId = new Map(rows.map((row) => [row.trade.id, row]));
  const sales: OpenSale[] = [];
  for (const { id, buyerId, problem, counts, why } of result.verdicts) {
    const row = byId.get(id);
    if (!row) continue;
    const { trade, wallet } = row;
    const { checkSalt: salt, txHash: tx } = trade;
    // Both IDs are random and never leave the server, so a code can't be guessed.
    const buyer = await leafOf(`${problem ? "problem" : "buyer"}:${seller.id}:${buyerId}`, "");
    sales.push({
      key: await keyOf(id),
      month: trade.settledAt.toISOString().slice(0, 7),
      said: problem ? "problem" : "arrived",
      buyer: buyer.slice(0, 24),
      counts,
      why,
      sealed: salt && !problem && wallet !== GONE ? await sealOf({ tx, wallet, salt }) : null,
    });
  }
  // In no order that says anything.
  sales.sort((a, b) => a.month.localeCompare(b.month) || a.key.localeCompare(b.key));
  return { username: seller.username, buyers: result.independentCounterparties, sales };
}

/** Opens the few envelopes that a phone picked. */
export async function openPicked(db: Db, username: string, keys: string[]): Promise<OpenedSale[]> {
  const seller = await checkable(db, username);
  const rows = (await salesToCheck(db, seller.id)).filter(({ trade }) => trade.checkSalt);
  const { verdicts } = await calculateTrust(db, seller.id);
  const problems = new Set(verdicts.filter(({ problem }) => problem).map(({ id }) => id));
  const opened: OpenedSale[] = [];
  for (const { trade, wallet } of rows) {
    if (!trade.checkSalt || problems.has(trade.id) || wallet === GONE) continue;
    const key = await keyOf(trade.id);
    if (keys.includes(key)) opened.push({ key, tx: trade.txHash, wallet, salt: trade.checkSalt });
  }
  return opened;
}

/** The buyer lets others check their payment, or stops that. */
export async function allowCheck(db: Db, tradeId: string, viewer: User, allow: boolean) {
  const [changed] = await db
    .update(trades)
    .set({ checkSalt: allow ? randomBytes(16).toString("hex") : null })
    .where(and(eq(trades.id, tradeId), eq(trades.buyerId, viewer.id)))
    .returning({ id: trades.id });
  if (!changed) throw new ApiError("not_found", "trade_not_found");
}
