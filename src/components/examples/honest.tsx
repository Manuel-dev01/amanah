"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { circleSeller, honestSeller, problemSeller, trustOf } from "@/lib/examples";
import type { AnchoredRecord } from "@/lib/trust/anchor";
import { buildTree, leafOf, rootFrom } from "@/lib/trust/merkle";
import type { PublicTrust } from "@/lib/trust/service";
import { Icon } from "../icons";
import { ErrorLine } from "../notice";
import { PersonHead, Record } from "../record";
import { Button } from "../ui/button";
import { GraphLegend, TradeGraph, type GraphNode } from "./graph";

const SIZE = 340;

export function HonestExample() {
  const t = useTranslations("Examples");
  const world = useMemo(() => honestSeller(), []);
  const trust = useMemo(() => trustOf(world), [world]);
  const buyers = [...new Set(world.trades.map(({ buyerId }) => buyerId!))];
  const nodes: GraphNode[] = [
    { id: world.seller, x: SIZE / 2, y: SIZE / 2, size: 74 },
    ...buyers.map((id, i) => {
      // Two rings, so that 23 faces fit a phone.
      const outer = i % 3 !== 1;
      const angle = (i / buyers.length) * Math.PI * 2 - Math.PI / 2;
      const far = outer ? 150 : 96;
      return {
        id,
        x: Math.round(SIZE / 2 + Math.cos(angle) * far),
        y: Math.round(SIZE / 2 + Math.sin(angle) * far),
        size: 34,
      };
    }),
  ];
  const count = trust.independentCounterparties;
  return (
    <>
      <section className="flex max-w-lg flex-col gap-4">
        <PersonHead trust={trust} />
        <Record trust={trust} onProblem={() => {}} />
      </section>
      <section className="flex max-w-lg flex-col gap-3">
        <h2 className="text-3xl">{t("graphTitle")}</h2>
        <p className="text-lg">{t("honestGraph", { count, trades: trust.settledTrades })}</p>
        <TradeGraph
          nodes={nodes}
          edges={buyers.map((from) => ({ from, to: world.seller, counted: true }))}
          width={SIZE}
          height={SIZE}
          label={t("honestAlt", { count, name: world.seller })}
          className="w-full"
        />
        <GraphLegend counted={t("legendCounted")} left={null} />
      </section>
      <CheckDemo trust={trust} />
    </>
  );
}

const SALT = "5a".repeat(32);
const written = ({ username, ...trust }: PublicTrust, people: number) =>
  JSON.stringify({
    v: 2,
    network: "example",
    username,
    walletLinked: trust.walletLinked,
    people,
    trades: trust.settledTrades,
    problems: trust.problems,
    score: trust.score,
  } satisfies AnchoredRecord);

/** The same sums as on a real record, with a fingerprint made on this page. */
function CheckDemo({ trust }: { trust: PublicTrust }) {
  const t = useTranslations("Examples");
  const common = useTranslations("Trust");
  const count = trust.independentCounterparties;
  const [people, setPeople] = useState(count);
  const [answer, setAnswer] = useState<{ saved: string; now: string } | null>(null);

  async function check(claimed: number) {
    setPeople(claimed);
    const others = [circleSeller(3, 0), problemSeller(false)].map(trustOf);
    const leaves = await Promise.all(
      [trust, ...others].map((one) => leafOf(written(one, one.independentCounterparties), SALT)),
    );
    const { root, paths } = await buildTree(leaves);
    const now = await rootFrom(await leafOf(written(trust, claimed), SALT), paths[0]);
    setAnswer({ saved: root, now });
  }
  const same = answer?.saved === answer?.now;
  return (
    <section className="flex max-w-lg flex-col items-start gap-3">
      <h2 className="text-3xl">{common("checkTitle")}</h2>
      <p className="text-lg">{t("checkBody")}</p>
      <p className="border-line w-full rounded-xl border-2 px-3.5 py-3 text-lg font-bold">
        {t("checkClaim", { name: trust.username, count: people })}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <Button variant="outline" onClick={() => check(count)}>
          {common("checkButton")}
        </Button>
        <Button variant="outline" onClick={() => check(230)}>
          {t("checkForge", { count: 230 })}
        </Button>
      </div>
      {answer && (
        <dl className="w-full text-sm">
          {(
            [
              [t("checkSaved"), answer.saved],
              [t("checkNow"), answer.now],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex flex-wrap gap-x-3 border-t py-2">
              <dt className="text-soft w-36 shrink-0">{label}</dt>
              <dd className="min-w-0 font-mono font-semibold break-all">{value.slice(0, 24)}…</dd>
            </div>
          ))}
        </dl>
      )}
      <div role="status">
        {answer && same && (
          <p className="flex items-center gap-3 text-lg font-bold">
            <Icon name="check" className="size-7" />
            {t("checkSame")}
          </p>
        )}
      </div>
      {answer && !same && <ErrorLine>{t("checkDiffers")}</ErrorLine>}
      <p className="text-soft text-sm">{t("checkWhere")}</p>
    </section>
  );
}
