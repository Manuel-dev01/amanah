import { countsForTrust, pairWeight, type TrustTrade } from "./engine";

/**
 * Trust engine v2: personalised PageRank over the settled-trade graph.
 *
 * Trust flows buyer -> seller, starting only from seed accounts. A ring of
 * fake accounts can trade with itself forever and still receive nothing,
 * because no trust ever flows in from outside. Shown beside the v1 sentence,
 * never instead of it.
 */
export interface RankOptions {
  damping?: number;
  iterations?: number;
  /** Per-edge multipliers from collusion flags, keyed `buyer>seller`. */
  multipliers?: ReadonlyMap<string, number>;
}

export function personalisedPageRank(
  trades: readonly TrustTrade[],
  seeds: readonly string[],
  now: Date,
  { damping = 0.85, iterations = 60, multipliers }: RankOptions = {},
): Map<string, number> {
  const pairs = new Map<string, TrustTrade[]>();
  const nodes = new Set<string>(seeds);
  for (const trade of trades) {
    if (!countsForTrust(trade)) continue;
    nodes.add(trade.buyerId).add(trade.sellerId);
    const key = `${trade.buyerId}>${trade.sellerId}`;
    const group = pairs.get(key);
    if (group) group.push(trade);
    else pairs.set(key, [trade]);
  }
  if (nodes.size === 0) return new Map();

  const outgoing = new Map<string, { to: string; weight: number }[]>();
  for (const [key, group] of pairs) {
    const [from, to] = key.split(">");
    const weight = pairWeight(group, now) * (multipliers?.get(key) ?? 1);
    if (weight <= 0) continue;
    const edges = outgoing.get(from) ?? [];
    edges.push({ to, weight });
    outgoing.set(from, edges);
  }

  const seedSet = new Set(seeds);
  const start = 1 / (seedSet.size || nodes.size);
  const teleport = new Map(
    [...nodes].map((n) => [n, seedSet.size === 0 || seedSet.has(n) ? start : 0]),
  );

  let rank = new Map(teleport);
  for (let i = 0; i < iterations; i++) {
    const next = new Map([...nodes].map((n) => [n, 0]));
    let dangling = 0;
    for (const [node, value] of rank) {
      const edges = outgoing.get(node);
      if (!edges) {
        dangling += value;
        continue;
      }
      const total = edges.reduce((sum, e) => sum + e.weight, 0);
      for (const { to, weight } of edges) {
        next.set(to, next.get(to)! + damping * value * (weight / total));
      }
    }
    for (const node of nodes) {
      // Walks that end, and random restarts, both go back to the seeds.
      const restart = (1 - damping + damping * dangling) * teleport.get(node)!;
      next.set(node, next.get(node)! + restart);
    }
    rank = next;
  }
  return rank;
}

export interface SeedCandidate {
  id: string;
  since: Date;
  independentCounterparties: number;
  problems: number;
  flagged: boolean;
}

const SEED_AGE_MS = 60 * 86_400_000;

/** Long-standing, diverse, clean accounts. */
export function chooseSeeds(candidates: readonly SeedCandidate[], now: Date): string[] {
  return candidates
    .filter(
      (c) =>
        !c.flagged &&
        c.problems === 0 &&
        c.independentCounterparties >= 10 &&
        now.getTime() - c.since.getTime() >= SEED_AGE_MS,
    )
    .map((c) => c.id);
}
