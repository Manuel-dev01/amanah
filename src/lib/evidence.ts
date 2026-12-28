import "server-only";
import { and, count, countDistinct, desc, eq, isNotNull, isNull, max, ne } from "drizzle-orm";
import { schema, type Db } from "@/lib/db";
import { network, PI_NETWORK } from "@/lib/pi/network";

const { trades, walletLinks, trustAnchors, agentPayments, proRenewals, users, ratings } = schema;

/** How often each part has really run on this site. No names and nobody's payment. */
export async function gatherEvidence(db: Db) {
  const here = eq(trades.network, PI_NETWORK);
  const onlyCount = { n: count() };
  const [[paid], [answered], [back], [linked], [renewing], [open]] = await Promise.all([
    db
      .select({ n: count(), last: max(trades.settledAt) })
      .from(trades)
      .where(and(here, isNotNull(trades.buyerId), ne(trades.buyerId, trades.sellerId))),
    db
      .select(onlyCount)
      .from(ratings)
      .innerJoin(trades, and(eq(trades.id, ratings.tradeId), eq(trades.buyerId, ratings.raterId)))
      .where(and(here, eq(ratings.value, "good"))),
    db
      .select(onlyCount)
      .from(trades)
      .where(and(here, isNotNull(trades.givenBackAt))),
    db
      .select({ n: countDistinct(walletLinks.userId) })
      .from(walletLinks)
      .where(and(eq(walletLinks.network, PI_NETWORK), isNotNull(walletLinks.linkedAt))),
    db.select(onlyCount).from(proRenewals),
    db
      .select(onlyCount)
      .from(users)
      .where(
        and(isNotNull(users.checkableAt), isNotNull(users.recordPublicAt), isNull(users.deletedAt)),
      ),
  ]);
  const [anchor = null] = await db
    .select()
    .from(trustAnchors)
    .orderBy(desc(trustAnchors.createdAt))
    .limit(1);
  const [report = null] = await db
    .select()
    .from(agentPayments)
    .where(and(eq(agentPayments.status, "settled"), eq(agentPayments.network, PI_NETWORK)))
    .orderBy(desc(agentPayments.settledAt))
    .limit(1);
  return {
    paid: paid.n,
    lastPaid: paid.last,
    answered: answered.n,
    givenBack: back.n,
    linked: linked.n,
    renewing: renewing.n,
    checkable: open.n,
    anchor: anchor && {
      contract: anchor.contractId,
      number: anchor.number,
      tx: anchor.txid,
      at: anchor.createdAt,
    },
    report: report && { tx: report.txHash, at: report.settledAt },
    contracts: network.rpcUrl !== null,
  };
}
