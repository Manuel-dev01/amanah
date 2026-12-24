"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { markStarted } from "@/lib/client/started";
import { Actions } from "./frame";
import { People } from "./people";
import { Button } from "./ui/button";

const STEPS = [
  { title: "title1", body: "body1", people: 8, perRow: 4 },
  { title: "title2", body: "body2", people: 4, perRow: 4 },
  { title: "title3", body: "body3", people: 2, perRow: 2 },
] as const;

/** Three screens that say what Amanah is for. Skippable at every step. */
export function FirstSteps({ onDone }: { onDone: () => void }) {
  const t = useTranslations("Start");
  const [at, setAt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (at > 0) heading.current?.focus();
  }, [at]);

  const step = STEPS[at];
  const last = at === STEPS.length - 1;
  function finish() {
    markStarted();
    onDone();
  }
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between pt-1.5 pr-2 pl-4">
        <span className="display text-2xl">Amanah</span>
        <Button variant="link" size="sm" className="px-3 text-base" onClick={finish}>
          {t("skip")}
        </Button>
      </header>
      <div className="flex flex-1 flex-col gap-4 px-4 pt-2 pb-4">
        <div className="flex min-h-44 flex-1 items-center">
          <People key={at} count={step.people} perRow={step.perRow} />
        </div>
        <div
          role="img"
          aria-label={t("step", { number: at + 1 })}
          className="flex items-center gap-2"
        >
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full",
                i === at ? "w-8.5" : "w-3.5",
                i <= at ? "bg-line" : "bg-rule",
              )}
            />
          ))}
        </div>
        <h1 ref={heading} tabIndex={-1} className="text-3xl break-words outline-none">
          {t(step.title)}
        </h1>
        <p className="text-lg">{t(step.body)}</p>
      </div>
      <Actions>
        <Button onClick={last ? finish : () => setAt(at + 1)}>
          {last ? t("continue") : t("next")}
        </Button>
      </Actions>
    </div>
  );
}
