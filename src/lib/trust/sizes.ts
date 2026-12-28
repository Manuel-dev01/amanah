/**
 * How big someone's sales are, only ever as a range: exact sums are nobody's
 * business, but a buyer about to pay far more than anyone before should know.
 */
const STEPS = [0.1, 1, 5, 10, 50, 100, 500, 1_000, 5_000, 10_000];
/** With fewer buyers a range would say what one of them paid. */
export const MIN_BUYERS_FOR_SIZES = 3;

/** `to` is null above the last step. */
export interface SizeRange {
  from: number;
  to: number | null;
}
export interface SaleSizes {
  usual: SizeRange;
  largest: SizeRange;
}

/** Which step an amount is on. */
export const sizeStep = (amount: number) =>
  Math.max(
    0,
    STEPS.findLastIndex((step) => amount >= step),
  );

export const rangeOf = (step: number): SizeRange => ({
  from: STEPS[step],
  to: STEPS[step + 1] ?? null,
});

/** The step in the middle, and the highest one. */
export function stepsOf(amounts: readonly number[]): { usual: number; largest: number } {
  const steps = amounts.map(sizeStep).sort((a, b) => a - b);
  return { usual: steps[Math.floor((steps.length - 1) / 2)], largest: steps[steps.length - 1] };
}

export const biggerThanAny = (amount: string | number, sizes: SaleSizes | null) =>
  sizes !== null && sizes.largest.to !== null && Number(amount) > sizes.largest.to;
