import { computeTrust, explain, type TrustPerson, type TrustTrade } from "@/lib/trust/engine";
import type { PublicTrust } from "@/lib/trust/service";

/**
 * Made-up sellers that show how records work. They live only in this file: they
 * are never saved, so no search, total or real record can include them. Their
 * numbers come from the same engine as everyone's.
 */
export const EXAMPLES = ["honest", "circle", "problem"] as const;
export type Example = (typeof EXAMPLES)[number];
export const isExample = (value: string): value is Example =>
  (EXAMPLES as readonly string[]).includes(value);

const DAY = 86_400_000;
/** Fixed, so an example reads the same every day and on every phone. */
export const EXAMPLE_NOW = new Date("2026-12-26T12:00:00Z");
const daysAgo = (days: number) => new Date(EXAMPLE_NOW.getTime() - days * DAY);

export interface World {
  seller: string;
  city: string;
  trades: TrustTrade[];
  people: TrustPerson[];
}

const person = (id: string, city: string | null, days = 300): TrustPerson => ({
  id,
  city,
  since: daysAgo(days),
});
let made = 0;
const sale = (
  buyerId: string,
  sellerId: string,
  amount: number,
  days: number,
  problem = false,
): TrustTrade => ({
  id: `example-${made++}`,
  buyerId,
  sellerId,
  amount,
  settledAt: daysAgo(days),
  arrived: !problem,
  buyerLinked: true,
  problem,
});

const BUYERS =
  "Ada,Bola,Chidi,Dami,Efe,Farida,Gozie,Halima,Ife,Jide,Kunle,Lola,Musa,Nneka,Obi,Peju,Rashid,Sade,Tari,Uche,Vera,Wale,Zara".split(
    ",",
  );
const CITIES = ["Lagos", "Ibadan", "Abuja", "Kano", "Enugu", "Jos", "Benin City"];

/** Seven months of ordinary sales, a few to people who came back. */
export function honestSeller(): World {
  const seller = "Ngozi";
  return {
    seller,
    city: "Lagos",
    people: [
      person(seller, "Lagos"),
      ...BUYERS.map((name, i) => person(name, CITIES[i % CITIES.length], 320 + i)),
    ],
    trades: [
      ...BUYERS.map((name, i) => sale(name, seller, 4 + ((i * 7) % 19), 214 - i * 9)),
      ...BUYERS.slice(0, 8).map((name, i) => sale(name, seller, 3 + i, 90 - i * 10)),
    ],
  };
}

/**
 * Three friends pass 10 Pi round, and two pass 20 Pi back and forth. Everyone
 * says everything arrived. `real` strangers buy something as well.
 */
export function circleSeller(rounds: number, real: number): World {
  const seller = "Dayo";
  const trades = Array.from({ length: rounds }, (_, round) => {
    const days = 20 - round / 2;
    return [
      sale("Tobi", seller, 10, days),
      sale(seller, "Femi", 10, days - 0.1),
      sale("Femi", "Tobi", 10, days - 0.2),
      sale("Kemi", seller, 20, days - 0.3),
      sale(seller, "Kemi", 20, days - 0.4),
    ];
  }).flat();
  const strangers = STRANGERS.slice(0, real);
  return {
    seller,
    city: "Abuja",
    people: [seller, "Tobi", "Femi", "Kemi", ...strangers].map((name) => person(name, null)),
    trades: [...trades, ...strangers.map((name, i) => sale(name, seller, 6 + i, 2 - i / 4))],
  };
}
export const STRANGERS = ["Grace", "Hassan", "Ines"];

/** Six good sales and one that went wrong, before and after it was settled. */
export function problemSeller(settled: boolean): World {
  const seller = "Linh";
  const buyers = ["An", "Binh", "Chi", "Dung", "Giang", "Hoa"];
  return {
    seller,
    city: "Da Nang",
    people: [seller, ...buyers, "Minh"].map((name) => person(name, null)),
    trades: [
      ...buyers.map((name, i) => sale(name, seller, 5 + i, 80 - i * 9)),
      // Settling it takes the mark off. It doesn't turn into a sale that arrived.
      { ...sale("Minh", seller, 8, 9), arrived: false, problem: !settled },
    ],
  };
}

export function recordOf(world: World) {
  return computeTrust(
    world.seller,
    world.trades,
    new Map(world.people.map((one) => [one.id, one])),
    EXAMPLE_NOW,
  );
}

/** The same numbers in the shape that every record on screen takes. */
export function trustOf(world: World): PublicTrust {
  const result = recordOf(world);
  return {
    username: world.seller,
    walletLinked: true,
    team: false,
    memberSince: daysAgo(300).toISOString(),
    city: world.city,
    canBePaid: false,
    score: result.score,
    independentCounterparties: result.independentCounterparties,
    unlinkedCounterparties: result.unlinkedCounterparties,
    settledTrades: result.settledTrades,
    unconfirmed: result.unconfirmed,
    cities: result.cities,
    daysActive: result.daysActive,
    problems: result.problems,
    smallSales: result.smallSales,
    returnedSales: result.returnedSales,
    latestProblem: null,
    explanation: explain(result),
    networkRank: null,
    computedAt: EXAMPLE_NOW.toISOString(),
  };
}
