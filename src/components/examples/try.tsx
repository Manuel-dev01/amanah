"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { trustOf, trySeller, type TryStory } from "@/lib/examples";
import { siteUrl } from "@/lib/site";
import { Icon } from "../icons";
import { ProgressLine } from "../lines";
import { Notice } from "../notice";
import { PaidBanner } from "../paid-banner";
import { People } from "../people";
import { PiAmount } from "../pi-amount";
import { QrCode } from "../qr-code";
import { PersonHead, ProblemLine, TrustSentence } from "../record";
import { Button } from "../ui/button";

const PRICE = "180";
const EXACT = "180.0073";
type Step = "scan" | "read" | "wallet" | "paid" | "done";
const START: TryStory = { said: null, again: 0, self: 0, returned: false };
type Attempt = "again" | "self" | "returned";

/**
 * A whole sale on one page: the buyer's phone, which you hold, and the
 * seller's, which follows. No request is made and no address is shown, so
 * nobody can pay anything by mistake.
 */
export function TryExample() {
  const t = useTranslations("Examples");
  const pay = useTranslations("Pay");
  const get = useTranslations("Receive");
  const words = useTranslations("Trade");
  const trustWords = useTranslations("Trust");
  const format = useFormatter();
  const [step, setStep] = useState<Step>("scan");
  const [story, setStory] = useState(START);
  const [last, setLast] = useState<Attempt | null>(null);
  const world = useMemo(() => trySeller(story), [story]);
  const trust = trustOf(world);
  const count = trust.independentCounterparties;
  const payments = world.trades.length;
  const name = trust.username;
  const buyer = t("tryBuyer");
  const item = t("cloth");
  const good = story.said === "good";

  const phones = useRef<HTMLDivElement>(null);
  const yours = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    // The button that was pressed is gone, so carry on from the new screen.
    yours.current?.focus({ preventScroll: true });
    if (phones.current && phones.current.getBoundingClientRect().top < 0)
      phones.current.scrollIntoView({ block: "start" });
  }, [step, story.said]);
  const go = (next: Step) => {
    moved.current = true;
    setStep(next);
  };
  const say = (said: "good" | "problem") => {
    setStory({ ...START, said });
    setLast(null);
    go("done");
  };
  const attempt = (what: Attempt) => {
    setLast(what);
    setStory((old) =>
      what === "returned" ? { ...old, returned: true } : { ...old, [what]: old[what] + 1 },
    );
  };

  const stage = { scan: "waiting", read: "seen", wallet: "paying" } as const;
  const drawing = (
    <People count={count} problems={trust.problems} fresh={good && !story.returned} />
  );
  return (
    <>
      <div
        ref={phones}
        className="col-span-full grid scroll-mt-14 grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[repeat(2,minmax(0,28rem))] lg:gap-14"
      >
        <Phone title={t("herPhone", { name })}>
          {step === "scan" || step === "read" || step === "wallet" ? (
            <div className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <PiAmount amount={PRICE} />
                <p className="min-w-0 text-sm break-words">{item}</p>
              </div>
              {step === "scan" && (
                <div className="mx-auto w-full max-w-44">
                  <QrCode
                    value={`${siteUrl()}/examples/try`}
                    label={get("qrAlt", { amount: PRICE })}
                  />
                </div>
              )}
              <div>
                <ProgressLine at={{ scan: 0.1, read: 0.5, wallet: 0.85 }[step]} />
                <p role="status" className="text-lg font-bold">
                  {get(stage[step], { name: buyer })}
                </p>
              </div>
            </div>
          ) : (
            <>
              <PaidBanner
                as="h3"
                title={good ? words("arrived") : pay("paid")}
                sum={get("paidFrom", { amount: PRICE, name: buyer })}
              />
              <div className="flex flex-col gap-3 p-4">
                <div className="hidden lg:block">{drawing}</div>
                <p role="status" className="text-lg">
                  {step === "paid"
                    ? get("waitWord", { name: buyer })
                    : good
                      ? get("joined", { name: buyer })
                      : t("herProblem", { name })}
                </p>
              </div>
            </>
          )}
        </Phone>

        <Phone title={t("yourPhone")} panel={yours} mine>
          {step === "scan" && (
            <div className="flex flex-col gap-3 p-4">
              <p className="text-lg">{t("tryScanBody", { name, item, amount: PRICE })}</p>
              <Button onClick={() => go("read")}>{t("tryScan")}</Button>
            </div>
          )}
          {step === "read" && (
            <div className="flex flex-col gap-3 p-4">
              <PersonHead trust={trust} />
              <h3 className="display text-3xl">{trustWords("people", { count })}</h3>
              {drawing}
              <p className="text-sm">
                <TrustSentence trust={trust} />
              </p>
              <ProblemLine problems={trust.problems} plain />
              <p className="flex gap-2.5 text-sm">
                <Icon name="warning" />
                <span className="min-w-0">
                  <b>{pay("final")}</b> {pay("finalWho")}
                </span>
              </p>
              <Button onClick={() => go("wallet")}>{pay("payAmount", { amount: PRICE })}</Button>
            </div>
          )}
          {step === "wallet" && (
            <div className="flex flex-col gap-3 p-4">
              <h3 className="display text-3xl">{t("tryWallet")}</h3>
              <p>{t("tryWalletBody")}</p>
              <div className="border-line rounded-xl border-2 border-dashed px-3.5 py-3">
                <PiAmount amount={EXACT} />
                <p className="text-sm">{t("tryTo", { name })}</p>
              </div>
              <p className="text-sm">{t("tryExtra", { name })}</p>
              <Button onClick={() => go("paid")}>{t("trySend")}</Button>
            </div>
          )}
          {step === "paid" && (
            <>
              <PaidBanner
                as="h3"
                title={pay("paid")}
                sum={pay("paidTo", { amount: PRICE, name })}
              />
              <div className="flex flex-col gap-3 p-4">
                <h3 className="display text-3xl">{pay("haveItTitle")}</h3>
                <p className="text-lg">{pay("haveItBody", { name })}</p>
                <Button onClick={() => say("good")}>
                  <Icon name="check" />
                  {pay("haveIt")}
                </Button>
                <Button variant="outline" onClick={() => say("problem")}>
                  {t("tryNever")}
                </Button>
              </div>
            </>
          )}
          {step === "done" && (
            <div className="flex flex-col gap-3 p-4">
              <h3 className="display text-3xl">{words(good ? "saidArrived" : "saidProblem")}</h3>
              {drawing}
              <p role="status" className="text-lg font-bold">
                {trustWords("people", { count })}
              </p>
              {good ? (
                !story.returned && <p>{t("tryYou", { name })}</p>
              ) : (
                <>
                  <ProblemLine problems={trust.problems} plain />
                  <p>{t("tryReported", { name })}</p>
                </>
              )}
              {!good && (
                <Button variant="outline" onClick={() => say("good")}>
                  {t("tryCame")}
                </Button>
              )}
            </div>
          )}
        </Phone>
      </div>

      {step === "done" && good && (
        <section className="flex max-w-lg flex-col gap-4">
          <h2 className="text-3xl">{t("cheatTitle")}</h2>
          <dl className="grid grid-cols-2 gap-3">
            {(
              [
                [t("payments", { name }), payments, false],
                [t("counted"), count, true],
              ] as const
            ).map(([label, value, main]) => (
              <div
                key={label}
                className={cn(
                  "flex min-w-0 flex-col rounded-xl px-3 py-2",
                  main ? "border-line border-3" : "bg-wash",
                )}
              >
                <dt className="text-sm break-words">{label}</dt>
                <dd className="display mt-auto text-4xl">{format.number(value)}</dd>
              </div>
            ))}
          </dl>
          <div role="status">{last && <Notice>{t(`cheat.${last}`, { name, count })}</Notice>}</div>
          <div className="flex flex-col gap-2.5">
            <Button variant="outline" disabled={story.returned} onClick={() => attempt("again")}>
              {t("tryAgain", { name })}
            </Button>
            <Button variant="outline" disabled={story.returned} onClick={() => attempt("self")}>
              {t("trySelf", { name })}
            </Button>
            <Button variant="outline" disabled={story.returned} onClick={() => attempt("returned")}>
              {t("tryBack", { name })}
            </Button>
          </div>
          <p className="text-soft text-sm">{t("whyEngine")}</p>
        </section>
      )}
      {step !== "scan" && (
        <Button
          variant="link"
          size="sm"
          className="col-span-full justify-self-start px-0"
          onClick={() => {
            setStory(START);
            setLast(null);
            go("scan");
          }}
        >
          {t("startOver")}
        </Button>
      )}
    </>
  );
}

function Phone({
  title,
  mine = false,
  panel,
  children,
}: {
  title: string;
  /** The one you hold. */
  mine?: boolean;
  panel?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-sans text-lg font-bold tracking-normal">{title}</h2>
      <div
        ref={panel}
        tabIndex={-1}
        className={cn(
          "overflow-hidden rounded-[1.625rem] border-5 bg-white outline-none",
          mine ? "border-line" : "border-ink",
        )}
      >
        {children}
      </div>
    </section>
  );
}
