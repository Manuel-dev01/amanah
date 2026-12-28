import { computeTrust, explain, type TrustPerson, type TrustTrade } from "@/lib/trust/engine";
import { rangeOf } from "@/lib/trust/sizes";
import type { PublicTrust } from "@/lib/trust/service";

/**
 * Made-up sellers that show how records work. They live only in this file: they
 * are never saved, so no search, total or real record can include them. Their
 * numbers come from the same engine as everyone's.
 */
export const EXAMPLES = ["try", "honest", "circle", "problem"] as const;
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
  returned = false,
): TrustTrade => ({
  id: `example-${made++}`,
  buyerId,
  sellerId,
  amount,
  settledAt: daysAgo(days),
  arrived: !problem,
  buyerLinked: true,
  problem,
  returned,
});

const BUYERS =
  "Ada,Bola,Chidi,Dami,Efe,Farida,Gozie,Halima,Ife,Jide,Kunle,Lola,Musa,Nneka,Obi,Peju,Rashid,Sade,Tari,Uche,Vera,Wale,Zara".split(
    ",",
  );
const CITIES = ["Lagos", "Ibadan", "Abuja", "Kano", "Enugu", "Jos", "Benin City"];

/** Seven months of ordinary sales, a few to people who came back. */
export function honestSeller(): World {
  const seller = "Amina";
  return {
    seller,
    city: "Lagos",
    people: [
      person(seller, "Lagos"),
      ...BUYERS.map((name, i) => person(name, CITIES[i % CITIES.length], 320 + i)),
    ],
    trades: [
      ...BUYERS.map((name, i) => sale(name, seller, 60 + ((i * 7) % 19) * 15, 214 - i * 9)),
      ...BUYERS.slice(0, 8).map((name, i) => sale(name, seller, 45 + i * 15, 90 - i * 10)),
    ],
  };
}

/** What someone trying the pretend trade has done so far. */
export interface TryStory {
  said: "good" | "problem" | null;
  /** More purchases by the same buyer. */
  again: number;
  /** Requests the seller paid herself. */
  self: number;
  /** She sent all of it back outside Amanah. */
  returned: boolean;
}

/** The honest seller, and you as one more buyer. */
export function trySeller({ said, again, self, returned }: TryStory): World {
  const world = honestSeller();
  const { seller } = world;
  const you = "You";
  const many = (count: number, buyer: string) =>
    Array.from({ length: count }, () => sale(buyer, seller, 180, 0, false, returned));
  return {
    ...world,
    people: [...world.people, person(you, null)],
    trades: [
      ...world.trades,
      ...(said === "problem" ? [sale(you, seller, 180, 0, true)] : []),
      ...(said === "good" ? many(1 + again, you) : []),
      ...many(self, seller),
    ],
  };
}

/**
 * Three friends pass 10 Pi round, and two pass 20 Pi back and forth. Everyone
 * says everything arrived. `real` strangers buy something as well, and with
 * `returned` their Pi goes back to them outside Amanah.
 */
export function circleSeller(rounds: number, real: number, returned = false): World {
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
    trades: [
      ...trades,
      ...strangers.map((name, i) => sale(name, seller, 6 + i, 2 - i / 4, false, returned)),
    ],
  };
}
export const STRANGERS = ["Grace", "Hassan", "Ines"];

/** Six good sales and one that went wrong, and what the seller did about it. */
export function problemSeller(settled: boolean, givenBack = false): World {
  const seller = "Linh";
  const buyers = ["An", "Binh", "Chi", "Dung", "Giang", "Hoa"];
  return {
    seller,
    city: "Da Nang",
    people: [seller, ...buyers, "Minh"].map((name) => person(name, null)),
    trades: [
      ...buyers.map((name, i) => sale(name, seller, 90 + i * 20, 80 - i * 9)),
      // Settling it takes the mark off. It doesn't turn into a sale that arrived.
      { ...sale("Minh", seller, 150, 9), arrived: false, problem: !settled, givenBack },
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
    unanswered: result.unanswered,
    cities: result.cities,
    daysActive: result.daysActive,
    problems: result.problems,
    problemsGivenBack: result.problemsGivenBack,
    smallSales: result.smallSales,
    returnedSales: result.returnedSales,
    sizes: result.sizes && {
      usual: rangeOf(result.sizes.usual),
      largest: rangeOf(result.sizes.largest),
    },
    latestProblem: null,
    explanation: explain(result),
    networkRank: null,
    praise: {},
    earlierProblems: 0,
    checkable: false,
    computedAt: EXAMPLE_NOW.toISOString(),
  };
}
