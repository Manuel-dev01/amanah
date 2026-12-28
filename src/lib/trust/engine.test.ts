import { describe, expect, it } from "vitest";
import {
  computeTrust,
  explain,
  pairWeight,
  recencyDecay,
  type TrustPerson,
  type TrustTrade,
} from "./engine";
import { chooseSeeds, personalisedPageRank } from "./pagerank";

const NOW = new Date("2027-01-05T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
let n = 0;
const trade = (buyerId: string, sellerId: string, over: Partial<TrustTrade> = {}): TrustTrade => ({
  id: `t${n++}`,
  buyerId,
  sellerId,
  amount: 10,
  settledAt: daysAgo(5),
  arrived: true,
  buyerLinked: true,
  problem: false,
  ...over,
});
const people = (ids: string[], over: Partial<TrustPerson> = {}) =>
  new Map(ids.map((id) => [id, { id, since: daysAgo(400), city: null, ...over }]));
const buyers = (count: number) => Array.from({ length: count }, (_, i) => `b${i}`);

describe("weights", () => {
  it("halves every 90 days", () => {
    expect(recencyDecay(daysAgo(90), NOW)).toBeCloseTo(0.5);
    expect(recencyDecay(daysAgo(180), NOW)).toBeCloseTo(0.25);
  });

  it("caps what one repeat customer can add at two trades' worth", () => {
    const one = pairWeight([trade("b", "s")], NOW);
    const fifty = pairWeight(
      Array.from({ length: 50 }, () => trade("b", "s")),
      NOW,
    );
    expect(fifty).toBeLessThan(one * 2.001);
  });

  it("gives dust and problem trades no weight", () => {
    expect(pairWeight([trade("b", "s", { amount: 0.01 })], NOW)).toBe(0);
    expect(pairWeight([trade("b", "s", { problem: true })], NOW)).toBe(0);
  });
});

describe("computeTrust", () => {
  it("rewards many different buyers over one loyal one", () => {
    const wide = buyers(20).map((b) => trade(b, "s"));
    const narrow = Array.from({ length: 20 }, () => trade("b0", "s"));
    const ids = people(["s", ...buyers(20)]);
    const a = computeTrust("s", wide, ids, NOW);
    const b = computeTrust("s", narrow, ids, NOW);
    // The score saturates towards 100, so the gap is smaller than the raw 10x.
    expect(a.score).toBeGreaterThan(b.score * 4);
    expect(a.independentCounterparties).toBe(20);
    expect(b.independentCounterparties).toBe(1);
  });

  it("counts a sale only once its buyer has said something", () => {
    const paid = buyers(4).map((b, i) => trade(b, "s", { arrived: i === 0, problem: i === 1 }));
    expect(computeTrust("s", paid, people(["s", ...buyers(4)]), NOW)).toMatchObject({
      settledTrades: 2,
      independentCounterparties: 1,
      unconfirmed: 2,
      problems: 1,
    });
  });

  it("shows buyers without a linked wallet apart, and gives them no weight", () => {
    const trades = [
      trade("b0", "s"),
      trade("b1", "s", { buyerLinked: false }),
      trade("b2", "s", { buyerLinked: false, arrived: false, problem: true }),
    ];
    const ids = people(["s", ...buyers(3)]);
    const clean = trades.slice(0, 2);
    expect(computeTrust("s", trades, ids, NOW)).toMatchObject({
      independentCounterparties: 1,
      unlinkedCounterparties: 1,
      settledTrades: 3,
      problems: 1,
    });
    expect(computeTrust("s", clean, ids, NOW).score).toBe(
      computeTrust("s", [trades[0]], ids, NOW).score,
    );
  });

  it("sees one wallet behind two accounts as one buyer", () => {
    const from = (b: string, buyerWallet: string) =>
      trade(b, "s", { buyerLinked: false, buyerWallet });
    const trades = [from("b0", "W"), from("b1", "W"), from("b2", "X")];
    const result = computeTrust("s", trades, people(["s", ...buyers(3)]), NOW);
    expect(result.unlinkedCounterparties).toBe(2);
  });

  it("adds no buyer for a tiny sale, or for Pi that went back", () => {
    const trades = [
      trade("b0", "s"),
      trade("b1", "s", { amount: 0.09 }),
      trade("b2", "s", { returned: true }),
      trade("b3", "s", { buyerLinked: false, amount: 0.01 }),
      // A bigger sale counts, whatever else this buyer bought.
      trade("b4", "s", { amount: 0.05 }),
      trade("b4", "s", { amount: 0.1 }),
    ];
    const ids = people(["s", ...buyers(5)]);
    expect(computeTrust("s", trades, ids, NOW)).toMatchObject({
      independentCounterparties: 2,
      unlinkedCounterparties: 0,
      smallSales: 3,
      returnedSales: 1,
      settledTrades: 6,
    });
    const real = [trades[0], trades[5]];
    expect(computeTrust("s", trades, ids, NOW).score).toBe(computeTrust("s", real, ids, NOW).score);
  });

  it("counts ten problems from one buyer once", () => {
    const good = buyers(9).map((b) => trade(b, "s"));
    const bad = Array.from({ length: 10 }, () =>
      trade("rival", "s", { arrived: false, problem: true, amount: 0.1 }),
    );
    const ids = people(["s", "rival", ...buyers(9)]);
    const ten = computeTrust("s", [...good, ...bad], ids, NOW);
    expect(ten.problems).toBe(1);
    expect(ten.score).toBe(computeTrust("s", [...good, bad[0]], ids, NOW).score);
  });

  it("leaves out Amanah's own people", () => {
    const result = computeTrust("s", [trade("b0", "s", { team: true })], people(["s", "b0"]), NOW);
    expect(result).toMatchObject({ settledTrades: 0, unconfirmed: 0 });
  });

  it("ignores unknown and self trades", () => {
    const result = computeTrust(
      "s",
      [trade("s", "s"), { ...trade("b1", "s"), buyerId: null }],
      people(["s", "b1"]),
      NOW,
    );
    expect(result).toMatchObject({ score: 0, settledTrades: 0, independentCounterparties: 0 });
  });

  it("does not let someone buy a seller's reputation with purchases", () => {
    const result = computeTrust(
      "scammer",
      buyers(30).map((shop) => trade("scammer", shop, { amount: 1 })),
      people(["scammer", ...buyers(30)]),
      NOW,
    );
    expect(result.score).toBe(0);
    expect(result.settledTrades).toBe(0);
    expect(result.purchases).toBe(30);
  });

  it("drops the score sharply when buyers report problems", () => {
    const ids = people(["s", ...buyers(12)]);
    const clean = computeTrust(
      "s",
      buyers(12).map((b) => trade(b, "s")),
      ids,
      NOW,
    );
    const bad = computeTrust(
      "s",
      buyers(12).map((b, i) => trade(b, "s", { problem: i < 4 })),
      ids,
      NOW,
    );
    expect(bad.problems).toBe(4);
    expect(bad.score).toBeLessThan(clean.score * 0.4);
  });

  it("counts distinct cities, ignoring case", () => {
    const ids = people(["s", "b0", "b1", "b2"]);
    ids.get("b0")!.city = "Lagos";
    ids.get("b1")!.city = "lagos ";
    ids.get("b2")!.city = "Hanoi";
    const result = computeTrust(
      "s",
      ["b0", "b1", "b2"].map((b) => trade(b, "s")),
      ids,
      NOW,
    );
    expect(result.cities).toBe(2);
  });
});

describe("collusion defence", () => {
  it("flags ping-pong pairs", () => {
    const result = computeTrust(
      "a",
      [trade("b", "a"), trade("a", "b", { amount: 9.5 }), trade("honest", "a")],
      people(["a", "b", "honest"]),
      NOW,
    );
    expect(result.flags.map((f) => f.code)).toContain("reciprocal");
    expect(result.independentCounterparties).toBe(1);
  });

  it("does not flag two merchants who bought very different amounts", () => {
    const result = computeTrust(
      "a",
      [trade("b", "a", { amount: 100 }), trade("a", "b", { amount: 5 })],
      people(["a", "b"]),
      NOW,
    );
    expect(result.flags).toEqual([]);
  });

  it.each([3, 4])("flags the same Pi going round between %i people", (size) => {
    const circle = ["a", "b", "c", "d"].slice(0, size);
    // Each pays the next, and all of them have honest buyers besides.
    const round = circle.map((from, i) => trade(from, circle[(i + 1) % size]));
    const honest = circle.map((seller) => trade(`fan-${seller}`, seller));
    const all = people([...circle, ...circle.map((seller) => `fan-${seller}`)]);
    for (const one of circle) {
      const result = computeTrust(one, [...round, ...honest], all, NOW);
      expect(result.flags.map((f) => f.code)).toContain("circle");
      expect(result.independentCounterparties).toBe(1);
    }
  });

  it("doesn't take a busy market for a circle", () => {
    const sellers = ["a", "b", "c"];
    const round = sellers.map((from, i) => trade(from, sellers[(i + 1) % 3]));
    const customers = sellers.flatMap((s) => buyers(4).map((b) => trade(`${s}-${b}`, s)));
    const all = people([...sellers, ...customers.map((t) => t.buyerId!)]);
    const result = computeTrust("a", [...round, ...customers], all, NOW);
    expect(result.flags).toEqual([]);
    expect(result.independentCounterparties).toBe(5);
  });

  it("counts someone who deleted their data and came back as one person", () => {
    const all = people(["s", "old", "new", "other"]);
    all.set("old", { ...all.get("old")!, person: "ada" });
    all.set("new", { ...all.get("new")!, since: daysAgo(10), person: "ada" });
    const result = computeTrust(
      "s",
      ["old", "new", "other"].map((b) => trade(b, "s")),
      all,
      NOW,
    );
    expect(result.independentCounterparties).toBe(2);
  });

  it("flags a ring that only trades with itself", () => {
    const ring = ["a", "b", "c", "d", "e"];
    const trades = ring.flatMap((seller, i) =>
      ring.filter((_, j) => j > i).map((buyer) => trade(buyer, seller, { amount: 10 + i })),
    );
    const honest = computeTrust(
      "s",
      buyers(4).map((b) => trade(b, "s")),
      people(["s", ...buyers(4)]),
      NOW,
    );
    const result = computeTrust("a", trades, people(ring), NOW);
    expect(result.flags.map((f) => f.code)).toContain("isolated_cluster");
    expect(result.independentCounterparties).toBe(0);
    expect(result.score).toBeLessThan(honest.score / 2);
  });

  it("does not flag buyers who don't know each other", () => {
    const result = computeTrust(
      "s",
      buyers(6).map((b) => trade(b, "s")),
      people(["s", ...buyers(6)]),
      NOW,
    );
    expect(result.flags).toEqual([]);
  });

  it("flags a burst from brand-new accounts but not from old wallets", () => {
    const trades = buyers(6).map((b) => trade(b, "s"));
    const fresh = people(["s", ...buyers(6)], { since: daysAgo(6) });
    const old = people(["s", ...buyers(6)]);
    expect(computeTrust("s", trades, fresh, NOW).flags.map((f) => f.code)).toEqual([
      "new_account_burst",
    ]);
    expect(computeTrust("s", trades, old, NOW).flags).toEqual([]);
  });
});

describe("explain", () => {
  it("reads as one plain sentence", () => {
    const base = {
      score: 1,
      purchases: 0,
      flags: [],
      problems: 0,
      problemsGivenBack: 0,
      unconfirmed: 0,
      unanswered: 0,
      smallSales: 0,
      returnedSales: 0,
      sizes: null,
    };
    expect(
      explain({
        ...base,
        settledTrades: 41,
        unlinkedCounterparties: 2,
        independentCounterparties: 37,
        cities: 9,
        daysActive: 63,
      }),
    ).toBe(
      "41 sales confirmed by their buyers: 37 different buyers paying from their own wallet in 9 cities " +
        "over 63 days. 2 more buyers say it arrived, but not whose wallet paid.",
    );
    expect(
      explain({
        ...base,
        settledTrades: 1,
        unlinkedCounterparties: 0,
        independentCounterparties: 1,
        cities: 0,
        daysActive: 1,
      }),
    ).toBe(
      "1 sale confirmed by their buyers: 1 different buyer paying from their own wallet over 1 day.",
    );
  });
});

describe("personalised PageRank (v2)", () => {
  it("gives a self-trading ring nothing, however busy it is", () => {
    const honest = [trade("seed", "shop"), trade("shop", "farm")];
    const ring = Array.from({ length: 30 }, (_, i) => trade(`r${i % 3}`, `r${(i + 1) % 3}`));
    const rank = personalisedPageRank([...honest, ...ring], ["seed"], NOW);
    expect(rank.get("shop")).toBeGreaterThan(0.1);
    expect(rank.get("r0")).toBe(0);
  });

  it("conserves total trust", () => {
    const trades = [trade("a", "b"), trade("b", "c"), trade("c", "a"), trade("a", "d")];
    const total = [...personalisedPageRank(trades, ["a"], NOW).values()].reduce((x, y) => x + y, 0);
    expect(total).toBeCloseTo(1, 9);
  });

  it("only seeds long-standing, diverse, clean accounts", () => {
    const good = {
      id: "good",
      since: daysAgo(100),
      independentCounterparties: 12,
      problems: 0,
      problemsGivenBack: 0,
      flagged: false,
    };
    expect(
      chooseSeeds(
        [
          good,
          { ...good, id: "new", since: daysAgo(10) },
          { ...good, id: "narrow", independentCounterparties: 3 },
          { ...good, id: "flagged", flagged: true },
          { ...good, id: "bad", problems: 1 },
        ],
        NOW,
      ),
    ).toEqual(["good"]);
  });
});
