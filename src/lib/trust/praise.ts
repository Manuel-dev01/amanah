/** What a happy buyer can say about a sale: fixed phrases, so nobody is insulted or sold to. */
export const PRAISE = ["quick", "described", "packed", "answers"] as const;
export type Praise = (typeof PRAISE)[number];
export const MAX_PRAISE = 2;
/** One buyer's phrase could point at them. */
export const MIN_PRAISE = 2;

/** Different buyers per phrase, the most common first. */
export function countPraise(
  said: readonly { buyer: string; praise: readonly Praise[] | null }[],
): Partial<Record<Praise, number>> {
  const counted = PRAISE.map((phrase) => {
    const buyers = said.filter(({ praise }) => praise?.includes(phrase)).map(({ buyer }) => buyer);
    return [phrase, new Set(buyers).size] as const;
  });
  return Object.fromEntries(counted.filter(([, n]) => n >= MIN_PRAISE));
}
