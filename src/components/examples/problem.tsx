"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { problemSeller, trustOf } from "@/lib/examples";
import { Notice } from "../notice";
import { Face, People } from "../people";
import { PersonHead, ProblemLine } from "../record";

/** One problem from the payment to the outcome, with the record at each step. */
export function ProblemExample() {
  const t = useTranslations("Examples");
  const trade = useTranslations("Trade");
  const open = trustOf(problemSeller(false));
  const settled = trustOf(problemSeller(true));
  const back = trustOf(problemSeller(false, true));
  const seller = open.username;
  const buyer = "Minh";
  const said = (name: string, text: string) => (
    <div className="flex flex-wrap gap-3">
      <Face name={name} className="size-11" />
      <div className="bg-wash min-w-0 flex-1 basis-40 rounded-xl px-3.5 py-2.5">
        <p className="text-sm font-bold">{name}</p>
        <p>{text}</p>
      </div>
    </div>
  );
  const steps: { title: string; problems: number; body?: ReactNode }[] = [
    { title: t("stepPaid", { buyer, seller }), problems: 0 },
    {
      title: t("stepReport", { buyer }),
      problems: open.problems,
      body: said(buyer, t("saidBuyer")),
    },
    {
      title: t("stepAnswer", { seller }),
      problems: open.problems,
      body: said(seller, t("saidSeller")),
    },
    {
      title: t("stepAi"),
      problems: open.problems,
      body: (
        <div className="border-line flex flex-col gap-1.5 rounded-2xl border-3 p-3.5">
          <p className="text-soft text-sm font-bold">{trade("byAi")}</p>
          <p className="display text-2xl leading-tight">{trade("outcome.shared")}</p>
          <p className="text-sm">{t("aiSummary")}</p>
          <p className="text-sm font-semibold">{trade("counts")}</p>
        </div>
      ),
    },
    {
      title: t("stepAgree"),
      problems: settled.problems,
      body: <Notice>{trade("noPiMoved")}</Notice>,
    },
  ];
  return (
    <>
      <section className="flex max-w-lg flex-col gap-4">
        <PersonHead trust={settled} />
        <People count={open.independentCounterparties} problems={open.problems} />
        <p className="text-lg">{t("problemPicture")}</p>
      </section>
      <section className="flex max-w-lg flex-col gap-3">
        <h2 className="text-3xl">{t("stepsTitle")}</h2>
        <ol className="flex flex-col">
          {steps.map(({ title, problems, body }, i) => (
            <li key={title} className="flex gap-[14px]">
              <div aria-hidden className="flex flex-col items-center">
                <span className="display bg-line grid size-[36px] shrink-0 place-items-center rounded-full text-[20px] text-white">
                  {i + 1}
                </span>
                {i < steps.length - 1 && <span className="bg-line w-1 flex-1" />}
              </div>
              <div
                className={cn(
                  "flex min-w-0 flex-1 flex-col gap-2.5",
                  i < steps.length - 1 && "pb-7",
                )}
              >
                <h3 className="pt-1 font-sans text-lg font-bold tracking-normal break-words">
                  {title}
                </h3>
                {body}
                <div className="text-sm">
                  <p className="text-soft">{t("recordSays", { seller })}</p>
                  <ProblemLine plain problems={problems} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="flex max-w-lg flex-col gap-3">
        <h2 className="text-3xl">{t("backTitle", { seller })}</h2>
        <p>{t("backBody", { seller })}</p>
        <div className="text-sm">
          <p className="text-soft">{t("recordSays", { seller })}</p>
          <ProblemLine plain problems={back.problems} givenBack={back.problemsGivenBack} />
        </div>
        <p className="text-soft text-sm">{t("noRefund")}</p>
      </section>
    </>
  );
}
