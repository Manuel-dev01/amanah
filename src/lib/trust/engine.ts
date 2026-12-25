/**
 * Trust engine v1 (docs/SPEC.md, section 4). Pure functions: settled trades
 * in, an explainable score out.
 *
 * A trade is an edge buyer -> seller: the buyer put Pi behind this seller.
 * Only incoming edges build a seller's record. Purchases are reported
 * separately, because otherwise someone could buy a trusted-looking profile
 * with a handful of cheap purchases and then start scamming.
 */

const DAY_MS = 86_400_000;
export const HALF_LIFE_DAYS = 90;
/** Below this a trade is settled history but carries no weight (dust). */
export const MIN_WEIGHTED_AMOUNT = 0.1;
const SCORE_SCALE = 25;

export interface TrustTrade {
  id: string;
  buyerId: string | null;
  sellerId: string;
  amount: number;
  settledAt: Date;
  bothVerified: boolean;
  /** Whether this sale stands as a problem on the seller's record. */
  problem: boolean;
}

export interface TrustPerson {
  id: string;
  /** Earliest known activity: wallet history or joining Amanah, whichever is older. */
  since: Date;
  city: string | null;
  /** The same for every account one person has had. */
  person?: string | null;
}

export type FlagCode = "reciprocal" | "circle" | "isolated_cluster" | "new_account_burst";
export interface TrustFlag {
  code: FlagCode;
  reason: string;
  /** Counterparties whose edges are down-weighted by this flag. */
  counterparties: string[];
}

export interface TrustResult {
  score: number;
  /** Different verified people who paid this seller, excluding flagged rings. */
  independentCounterparties: number;
  settledTrades: number;
  cities: number;
  daysActive: number;
  problems: number;
  purchases: number;
  flags: TrustFlag[];
}

const FLAG_WEIGHT: Record<FlagCode, number> = {
  reciprocal: 0.1,
  circle: 0.1,
  isolated_cluster: 0.25,
  new_account_burst: 0.25,
};

type VerifiedTrade = TrustTrade & { buyerId: string };

export function countsForTrust(trade: TrustTrade): trade is VerifiedTrade {
  return trade.bothVerified && trade.buyerId !== null && trade.buyerId !== trade.sellerId;
}

export function recencyDecay(settledAt: Date, now: Date): number {
  const ageDays = Math.max(0, (now.getTime() - settledAt.getTime()) / DAY_MS);
  return 0.5 ** (ageDays / HALF_LIFE_DAYS);
}

/**
 * Weight of one buyer's trades with one seller. Each repeat is worth half the
 * one before, so a single counterparty can never add more than two trades'
 * worth however often they come back.
 */
export function pairWeight(trades: readonly TrustTrade[], now: Date): number {
  return [...trades]
    .sort((a, b) => a.settledAt.getTime() - b.settledAt.getTime())
    .reduce((sum, trade, index) => {
      if (trade.amount < MIN_WEIGHTED_AMOUNT) return sum;
      if (trade.problem) return sum;
      return sum + Math.log1p(trade.amount) * 0.5 ** index * recencyDecay(trade.settledAt, now);
    }, 0);
}

function groupByBuyer(trades: readonly VerifiedTrade[]): Map<string, VerifiedTrade[]> {
  const groups = new Map<string, VerifiedTrade[]>();
  for (const trade of trades) {
    const group = groups.get(trade.buyerId);
    if (group) group.push(trade);
    else groups.set(trade.buyerId, [trade]);
  }
  return groups;
}

/**
 * Someone who deleted their data and came back is still one person. Joins all
 * their accounts into the newest, except that an old account's sales don't
 * become this person's own: their record went with their data.
 */
export function joinAccounts(
  userId: string,
  trades: readonly TrustTrade[],
  people: ReadonlyMap<string, TrustPerson>,
): { trades: TrustTrade[]; people: Map<string, TrustPerson> } {
  const newest = new Map<string, TrustPerson>();
  const oldestFirst = [...people.values()].sort((a, b) => a.since.getTime() - b.since.getTime());
  for (const one of oldestFirst) {
    const key = one.person ?? one.id;
    const other = newest.get(key);
    const keep = other?.id === userId ? other : one;
    newest.set(key, { ...keep, since: other?.since ?? one.since });
  }
  const accountOf = (id: string) => newest.get(people.get(id)?.person ?? id)?.id ?? id;
  return {
    people: new Map([...newest.values()].map((one) => [one.id, one])),
    trades: trades.map((trade) => {
      const seller = accountOf(trade.sellerId);
      return {
        ...trade,
        buyerId: trade.buyerId && accountOf(trade.buyerId),
        sellerId:
          seller === userId && trade.sellerId !== userId ? `before:${trade.sellerId}` : seller,
      };
    }),
  };
}

const SIMILAR = 0.75;
const similar = (a: number, b: number) => Math.min(a, b) / Math.max(a, b) >= SIMILAR;

/** A pays B and B pays A in similar amounts: Pi going in a circle. */
export function findReciprocal(userId: string, trades: readonly VerifiedTrade[]): TrustFlag | null {
  const inbound = new Map<string, number>();
  const outbound = new Map<string, number>();
  for (const t of trades) {
    if (t.sellerId === userId) inbound.set(t.buyerId, (inbound.get(t.buyerId) ?? 0) + t.amount);
    if (t.buyerId === userId) outbound.set(t.sellerId, (outbound.get(t.sellerId) ?? 0) + t.amount);
  }
  const pairs = [...inbound].filter(([other, received]) => {
    const sent = outbound.get(other) ?? 0;
    return sent > 0 && similar(sent, received);
  });
  if (pairs.length === 0) return null;
  return {
    code: "reciprocal",
    reason: `${pairs.length} counterparties sent and received similar amounts`,
    counterparties: pairs.map(([other]) => other),
  };
}

const CIRCLE_WINDOW_MS = 30 * DAY_MS;
/** People who trade with this many others are a market, not a circle of friends. */
const MARKET_SIZE = 3;

/**
 * A pays B, B pays C and C pays A, in similar amounts within a month: the same
 * Pi going round. Looks for circles of three and four people.
 */
export function findCircle(userId: string, trades: readonly VerifiedTrade[]): TrustFlag | null {
  const paid = new Map<string, Map<string, { amount: number; last: number }>>();
  const neighbours = new Map<string, Set<string>>();
  const meet = (a: string, b: string) => {
    const known = neighbours.get(a) ?? new Set<string>();
    neighbours.set(a, known.add(b));
  };
  for (const { buyerId, sellerId, amount, settledAt } of trades) {
    const from = paid.get(buyerId) ?? new Map<string, { amount: number; last: number }>();
    paid.set(buyerId, from);
    const edge = from.get(sellerId) ?? { amount: 0, last: 0 };
    from.set(sellerId, {
      amount: edge.amount + amount,
      last: Math.max(edge.last, settledAt.getTime()),
    });
    meet(buyerId, sellerId);
    meet(sellerId, buyerId);
  }

  const inCircle = new Set<string>();
  const isMarket = (members: string[]) =>
    members.every((member) => {
      const others = [...(neighbours.get(member) ?? [])];
      return others.filter((id) => id !== userId && !members.includes(id)).length >= MARKET_SIZE;
    });
  for (const [buyer, edges] of paid) {
    const sale = edges.get(userId);
    if (!sale || buyer === userId) continue;
    // Follow the same Pi from the seller back to this buyer.
    const follow = (at: string, between: string[]): string[] | null => {
      for (const [next, edge] of paid.get(at) ?? []) {
        if (next === userId || between.includes(next)) continue;
        if (!similar(edge.amount, sale.amount)) continue;
        if (Math.abs(edge.last - sale.last) > CIRCLE_WINDOW_MS) continue;
        if (next === buyer) {
          // Straight back is `findReciprocal`'s business.
          if (between.length > 0 && !isMarket([...between, buyer])) return [...between, buyer];
          continue;
        }
        const found = between.length < 2 ? follow(next, [...between, next]) : null;
        if (found) return found;
      }
      return null;
    };
    follow(userId, [])?.forEach((member) => inCircle.add(member));
  }
  if (inCircle.size === 0) return null;
  return {
    code: "circle",
    reason: `${inCircle.size} counterparties passed similar amounts round in a circle`,
    counterparties: [...inCircle],
  };
}

/** A group that trades almost only with itself. */
export function findIsolatedCluster(
  userId: string,
  trades: readonly VerifiedTrade[],
): TrustFlag | null {
  const neighbours = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    const set = neighbours.get(a) ?? new Set<string>();
    set.add(b);
    neighbours.set(a, set);
  };
  for (const t of trades) {
    link(t.buyerId, t.sellerId);
    link(t.sellerId, t.buyerId);
  }
  const direct = neighbours.get(userId) ?? new Set<string>();
  if (direct.size < 3) return null;

  const cluster = new Set([userId, ...direct]);
  let inside = 0;
  let outside = 0;
  for (const member of direct) {
    for (const other of neighbours.get(member) ?? []) {
      if (other === userId) continue;
      if (cluster.has(other)) inside++;
      else outside++;
    }
  }
  const density = inside / (direct.size * (direct.size - 1));
  const outsideShare = inside + outside === 0 ? 1 : outside / (inside + outside);
  if (density < 0.5 || outsideShare > 0.1) return null;
  return {
    code: "isolated_cluster",
    reason:
      `Group of ${cluster.size} trades mostly with itself ` +
      `(${Math.round(density * 100)}% linked, ${Math.round(outsideShare * 100)}% outside)`,
    counterparties: [...direct],
  };
}

const BURST_WINDOW_MS = 2 * DAY_MS;
const BURST_SIZE = 5;
const NEW_ACCOUNT_MS = 7 * DAY_MS;

/** Many trades in two days, all from accounts that barely existed. */
export function findNewAccountBurst(
  userId: string,
  trades: readonly VerifiedTrade[],
  people: ReadonlyMap<string, TrustPerson>,
): TrustFlag | null {
  const fresh = trades
    .filter((t) => {
      const buyer = people.get(t.buyerId);
      return (
        t.sellerId === userId &&
        buyer !== undefined &&
        t.settledAt.getTime() - buyer.since.getTime() < NEW_ACCOUNT_MS
      );
    })
    .sort((a, b) => a.settledAt.getTime() - b.settledAt.getTime());

  const suspects = new Set<string>();
  for (let start = 0, end = 0; end < fresh.length; end++) {
    while (fresh[end].settledAt.getTime() - fresh[start].settledAt.getTime() > BURST_WINDOW_MS) {
      start++;
    }
    const window = new Set(fresh.slice(start, end + 1).map((t) => t.buyerId));
    if (window.size >= BURST_SIZE) window.forEach((buyer) => suspects.add(buyer));
  }
  if (suspects.size === 0) return null;
  return {
    code: "new_account_burst",
    reason: `${suspects.size} brand-new accounts paid within two days`,
    counterparties: [...suspects],
  };
}

/** Multiplier for each flagged counterparty. The strictest flag wins. */
export function edgeMultipliers(flags: readonly TrustFlag[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const flag of flags) {
    for (const id of flag.counterparties) {
      out.set(id, Math.min(out.get(id) ?? 1, FLAG_WEIGHT[flag.code]));
    }
  }
  return out;
}

/**
 * @param allTrades the user's trades plus their counterparties' trades, which the
 *   cluster check needs
 */
export function computeTrust(
  userId: string,
  allTrades: readonly TrustTrade[],
  accounts: ReadonlyMap<string, TrustPerson>,
  now: Date,
): TrustResult {
  const { trades, people } = joinAccounts(userId, allTrades, accounts);
  const verified = trades.filter(countsForTrust);
  const sales = verified.filter((t) => t.sellerId === userId);
  const purchases = verified.filter((t) => t.buyerId === userId);

  const flags = [
    findReciprocal(userId, verified),
    findCircle(userId, verified),
    findIsolatedCluster(userId, verified),
    findNewAccountBurst(userId, verified, people),
  ].filter((flag): flag is TrustFlag => flag !== null);
  const multipliers = edgeMultipliers(flags);

  const byBuyer = groupByBuyer(sales);
  let weight = 0;
  for (const [buyerId, group] of byBuyer) {
    weight += pairWeight(group, now) * (multipliers.get(buyerId) ?? 1);
  }

  // People inside a flagged ring aren't independent, so they don't headline.
  const ring = new Set(
    flags.filter((f) => f.code !== "new_account_burst").flatMap((f) => f.counterparties),
  );
  const independent = [...byBuyer.keys()].filter((buyerId) => !ring.has(buyerId));
  const cities = new Set(
    independent
      .map((buyerId) => people.get(buyerId)?.city?.trim().toLowerCase())
      .filter((city): city is string => Boolean(city)),
  );

  const first = Math.min(...sales.map((t) => t.settledAt.getTime()));
  const problems = sales.filter((t) => t.problem).length;

  // Problems reduce the whole score, not only their own edge: one bad trade in
  // four should look very different from one in a hundred.
  const problemRate = sales.length === 0 ? 0 : problems / sales.length;
  const raw = 100 * (1 - Math.exp(-weight / SCORE_SCALE)) * (1 - problemRate) ** 2;

  return {
    score: Math.round(raw * 10) / 10,
    independentCounterparties: independent.length,
    settledTrades: sales.length,
    cities: cities.size,
    daysActive: sales.length === 0 ? 0 : Math.max(1, Math.ceil((now.getTime() - first) / DAY_MS)),
    problems,
    purchases: purchases.length,
    flags,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** English sentence for APIs. The app renders its own localised version. */
export function explain(r: TrustResult): string {
  if (r.settledTrades === 0) return "No settled trades with verified Pioneers yet.";
  const parts = [
    plural(r.settledTrades, "trade", "trades"),
    `with ${plural(r.independentCounterparties, "verified Pioneer", "different verified Pioneers")}`,
  ];
  if (r.cities > 0) parts.push(`in ${plural(r.cities, "city", "cities")}`);
  parts.push(`over ${plural(r.daysActive, "day", "days")}`);
  const sentence = `${parts.join(" ")}.`;
  return r.problems > 0
    ? `${sentence} ${plural(r.problems, "trade was", "trades were")} reported as a problem.`
    : sentence;
}
