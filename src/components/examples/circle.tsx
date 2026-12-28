"use client";

import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { circleSeller, recordOf, STRANGERS, trustOf } from "@/lib/examples";
import { PersonHead } from "../record";
import { People } from "../people";
import { Button } from "../ui/button";
import { GraphLegend, TradeGraph, type GraphNode } from "./graph";

const START = 3;
const MOST = 12;
const PLACES: GraphNode[] = [
  { id: "Dayo", x: 170, y: 128, size: 66, named: true },
  { id: "Tobi", x: 58, y: 48, size: 50, named: true },
  { id: "Femi", x: 58, y: 212, size: 50, named: true },
  { id: "Kemi", x: 288, y: 48, size: 50, named: true },
  { id: "Grace", x: 292, y: 150, size: 50, named: true },
  { id: "Hassan", x: 262, y: 238, size: 50, named: true },
  { id: "Ines", x: 164, y: 244, size: 50, named: true },
];

/** Raise the payments as often as you like: only a stranger moves the count. */
export function CircleExample() {
  const t = useTranslations("Examples");
  const words = useTranslations("Trust");
  const format = useFormatter();
  const [rounds, setRounds] = useState(START);
  const [real, setReal] = useState(0);
  const [back, setBack] = useState(false);
  const world = useMemo(() => circleSeller(rounds, real, back), [rounds, real, back]);
  const trust = trustOf(world);
  const { flags } = recordOf(world);
  const left = new Set([
    ...flags.flatMap(({ counterparties }) => counterparties),
    ...(back ? STRANGERS : []),
  ]);
  const pairs = new Map(world.trades.map((one) => [`${one.buyerId}-${one.sellerId}`, one]));
  const edges = [...pairs.values()].map(({ buyerId, sellerId }) => ({
    from: buyerId!,
    to: sellerId,
    counted: sellerId === world.seller && !left.has(buyerId!),
  }));
  const received = world.trades
    .filter(({ sellerId }) => sellerId === world.seller)
    .reduce((sum, { amount }) => sum + amount, 0);
  const count = trust.independentCounterparties;
  const nodes = PLACES.filter(({ id }) => world.people.some((one) => one.id === id));

  return (
    <>
      <section className="flex max-w-lg flex-col gap-4">
        <PersonHead trust={trust} />
        <People count={count} />
        <div role="status">
          <dl className="grid grid-cols-2 gap-3">
            {(
              [
                [t("payments", { name: world.seller }), trust.settledTrades, false],
                [t("received"), received, false],
                [t("counted"), count, true],
              ] as const
            ).map(([label, value, main]) => (
              <div
                key={label}
                className={
                  main
                    ? "border-line col-span-2 flex flex-col rounded-xl border-3 px-3 py-2"
                    : "bg-wash flex min-w-0 flex-col rounded-xl px-3 py-2.5"
                }
              >
                <dt className="text-sm break-words">{label}</dt>
                <dd className="display mt-auto text-4xl">{format.number(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex flex-col gap-2.5">
          <Button disabled={rounds >= MOST} onClick={() => setRounds((n) => n + 1)}>
            {t("again")}
          </Button>
          <Button
            variant="outline"
            disabled={real >= STRANGERS.length || back}
            onClick={() => setReal((n) => n + 1)}
          >
            {t("addReal")}
          </Button>
          <Button variant="outline" disabled={real === 0 || back} onClick={() => setBack(true)}>
            {t("sendBack")}
          </Button>
          <Button
            variant="link"
            size="sm"
            disabled={rounds === START && real === 0}
            onClick={() => {
              setRounds(START);
              setReal(0);
              setBack(false);
            }}
          >
            {t("startOver")}
          </Button>
        </div>
      </section>
      <section className="flex max-w-lg flex-col gap-3">
        <h2 className="text-3xl">{t("graphTitle")}</h2>
        <TradeGraph
          nodes={nodes}
          edges={edges}
          width={340}
          height={285}
          label={t("circleAlt", { count })}
          className="w-full"
        />
        <GraphLegend counted={count > 0 ? t("legendCounted") : null} left={t("legendLeft")} />
      </section>
      <section className="flex max-w-lg flex-col gap-2.5">
        <h2 className="text-3xl">{t("whyTitle")}</h2>
        <ul className="flex flex-col">
          {flags.some(({ code }) => code === "circle") && (
            <li className="border-t py-3 text-lg">{t("whyCircle")}</li>
          )}
          {flags.some(({ code }) => code === "reciprocal") && (
            <li className="border-t py-3 text-lg">{t("whyBack")}</li>
          )}
          {back && <li className="border-t py-3 text-lg">{t("whyReturned")}</li>}
          <li className="border-y py-3 text-lg">
            {count > 0 ? t("whyReal", { people: words("people", { count }) }) : t("whyNobody")}
          </li>
        </ul>
        <p className="text-soft text-sm">{t("whyEngine")}</p>
      </section>
    </>
  );
}
