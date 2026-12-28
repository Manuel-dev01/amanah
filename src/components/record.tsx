import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { PublicTrust } from "@/lib/trust/service";
import { PRAISE } from "@/lib/trust/praise";
import type { SizeRange } from "@/lib/trust/sizes";
import { Icon, ProblemSign } from "./icons";
import { LineDrawing } from "./lines";
import { Notice } from "./notice";
import { Face, People } from "./people";

/** "Wallet linked, Lagos" */
export function useWho() {
  const t = useTranslations("Common");
  return (trust: PublicTrust) => {
    const status = t(trust.walletLinked ? "walletLinked" : "walletNotLinked");
    return trust.city ? t("cityLine", { status, city: trust.city }) : status;
  };
}

export function Who({ trust }: { trust: PublicTrust }) {
  return useWho()(trust);
}

export function PersonHead({ trust, children }: { trust: PublicTrust; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <Face name={trust.username} className="size-14" />
      <div className="min-w-0 flex-1 basis-32">
        <p className="display text-2xl break-words">{trust.username}</p>
        <p className="text-sm break-words">
          <Who trust={trust} />
        </p>
      </div>
      {children}
    </div>
  );
}

/** The sentence under the number, in the reader's language. */
export function TrustSentence({ trust }: { trust: PublicTrust }) {
  const t = useTranslations("Trust");
  const values = {
    trades: trust.settledTrades,
    cities: trust.cities,
    days: trust.daysActive,
  };
  return <>{trust.cities > 0 ? t("sentenceCities", values) : t("sentence", values)}</>;
}

/** "10 to 50 Pi" */
function useSizeRange() {
  const t = useTranslations("Trust");
  const format = useFormatter();
  return ({ from, to }: SizeRange) =>
    to === null
      ? t("rangeOver", { from: format.number(from) })
      : t("range", { from: format.number(from), to: format.number(to) });
}

/** How big their sales usually are, as ranges. */
export function SaleSizes({ sizes }: { sizes: NonNullable<PublicTrust["sizes"]> }) {
  const t = useTranslations("Trust");
  const range = useSizeRange();
  const usual = range(sizes.usual);
  return sizes.usual.from === sizes.largest.from ? (
    <>{t("sizesSame", { usual })}</>
  ) : (
    <>{t("sizes", { usual, largest: range(sizes.largest) })}</>
  );
}

/** What the big number leaves out, said beside it so nobody is misled. */
export function RecordNotes({ trust, className }: { trust: PublicTrust; className?: string }) {
  const t = useTranslations("Trust");
  const { team, unlinkedCounterparties: unlinked, smallSales, returnedSales, unanswered } = trust;
  const unconfirmed = trust.unconfirmed - unanswered;
  const earlier = trust.earlierProblems;
  if (
    !team &&
    !unlinked &&
    !unconfirmed &&
    !smallSales &&
    !returnedSales &&
    !unanswered &&
    !earlier
  )
    return null;
  return (
    <div className={cn("text-soft flex flex-col gap-1 text-sm", className)}>
      {earlier > 0 && (
        <p className="text-problem flex items-start gap-2 font-bold">
          <ProblemSign className="mt-0.5 size-5 shrink-0" />
          <span className="min-w-0">{t("startedAgain", { count: earlier })}</span>
        </p>
      )}
      {team && <p className="font-semibold">{t("team")}</p>}
      {unlinked > 0 && <p>{t("unlinked", { count: unlinked })}</p>}
      {returnedSales > 0 && <p>{t("returnedSales", { count: returnedSales })}</p>}
      {smallSales > 0 && <p>{t("smallSales", { count: smallSales })}</p>}
      {unconfirmed > 0 && <p>{t("unconfirmed", { count: unconfirmed })}</p>}
      {unanswered > 0 && <p>{t("unanswered", { count: unanswered })}</p>}
    </div>
  );
}

/** "Came quickly (7)": what buyers picked, never what they wrote. */
export function PraiseLine({
  praise,
  className,
}: {
  praise: PublicTrust["praise"];
  className?: string;
}) {
  const t = useTranslations("Praise");
  const said = PRAISE.flatMap((phrase) => {
    const count = praise[phrase];
    return count ? [{ phrase, count }] : [];
  }).sort((a, b) => b.count - a.count);
  if (said.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm", className)}>
      <span>{t("buyersSay")}</span>
      <ul className="flex flex-wrap gap-1.5">
        {said.slice(0, 3).map(({ phrase, count }) => (
          <li key={phrase} className="bg-wash rounded-full px-3 py-1 font-semibold">
            {t("counted", { phrase: t(`phrase.${phrase}`), count })}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * How many different buyers say it arrived, drawn and said. The number leads,
 * the drawing backs it up, and problems are never tucked away.
 */
export function Record({
  trust,
  onProblem,
  drawingFirst = false,
}: {
  trust: PublicTrust;
  onProblem: () => void;
  drawingFirst?: boolean;
}) {
  const t = useTranslations("Trust");
  const count = trust.independentCounterparties;
  if (trust.settledTrades === 0) {
    return (
      <section className="flex flex-col gap-2">
        <People count={0} />
        <h1 className="text-3xl">{t("newTitle")}</h1>
        <p>{t("newBody")}</p>
        <RecordNotes trust={trust} />
      </section>
    );
  }
  const drawing = <People count={count} problems={trust.problems} />;
  return (
    <section className="flex flex-col gap-2">
      {drawingFirst && drawing}
      <h1 className="text-3xl">{t("people", { count })}</h1>
      {!drawingFirst && drawing}
      <p className="text-sm">
        <TrustSentence trust={trust} />
        {trust.sizes && (
          <>
            {" "}
            <SaleSizes sizes={trust.sizes} />
          </>
        )}
      </p>
      <PraiseLine praise={trust.praise} />
      <RecordNotes trust={trust} />
      <ProblemLine
        problems={trust.problems}
        givenBack={trust.problemsGivenBack}
        earlier={trust.earlierProblems}
        onOpen={onProblem}
      />
    </section>
  );
}

/** "The seller gave the Pi back." */
export function GivenBack({ problems, givenBack }: { problems: number; givenBack: number }) {
  const t = useTranslations("Trust");
  return <>{givenBack >= problems ? t("givenBack") : t("givenBackSome", { count: givenBack })}</>;
}

export function ProblemLine({
  problems,
  givenBack = 0,
  earlier = 0,
  onOpen,
  plain = false,
}: {
  problems: number;
  /** How many of them got their Pi back. */
  givenBack?: number;
  /** On a record they deleted. "No problems" would then mislead. */
  earlier?: number;
  onOpen?: () => void;
  /** Just the words, where there is nothing to open. */
  plain?: boolean;
}) {
  const t = useTranslations("Trust");
  const text = (
    <>
      {t("problems", { count: problems })}
      {problems > 0 && givenBack > 0 && (
        <span className="text-ink block font-semibold">
          <GivenBack problems={problems} givenBack={givenBack} />
        </span>
      )}
    </>
  );
  if (problems > 0 && plain) {
    return (
      <p className="text-problem flex items-center gap-2.5 font-bold">
        <ProblemSign />
        <span className="min-w-0">{text}</span>
      </p>
    );
  }
  if (problems === 0) {
    if (earlier > 0) return null;
    return (
      <p className="flex min-h-8 items-center gap-2.5 text-sm font-semibold">
        <LineDrawing shape="flat" className="w-8" />
        {text}
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      className="border-problem text-problem flex min-h-12 w-full items-center gap-2.5 rounded-lg border-2 bg-white px-3 py-1.5 text-left text-sm font-bold"
    >
      <ProblemSign />
      <span className="min-w-0 flex-1">{text}</span>
      <Icon name="next" className="size-5" />
    </button>
  );
}

/** Label and value pairs, one per line. */
type Fact = [label: string, value: ReactNode];

export function Facts({ rows }: { rows: (Fact | false)[] }) {
  return (
    <dl className="border-t text-sm">
      {rows
        .filter((row) => row !== false)
        .map(([label, value]) => (
          <div key={label} className="flex gap-3 border-b py-2.5">
            <dt className="text-soft w-26 shrink-0">{label}</dt>
            <dd className="min-w-0 flex-1 font-semibold break-words">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** What a buyer may know about a reported problem: when, what kind, where it stands. */
export function ProblemDetails({
  trust,
  as: Title = "h1",
  className,
}: {
  trust: PublicTrust;
  as?: "h1" | "h2";
  className?: string;
}) {
  const t = useTranslations("Trust");
  const format = useFormatter();
  const latest = trust.latestProblem;
  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <ProblemSign className="size-11" />
      <Title className="text-3xl">{t("problems", { count: trust.problems })}</Title>
      {latest && (
        <div>
          {trust.problems > 1 && <p className="pb-2">{t("newest")}</p>}
          <Facts
            rows={[
              [t("reportedOn"), format.dateTime(new Date(latest.at), { dateStyle: "long" })],
              [t("whatFor"), t(`reason.${latest.reason ?? "none"}`)],
              [t("now"), t(`state.${latest.state}`)],
              latest.givenBack && [t("thePi"), t("givenBackProof")],
            ]}
          />
        </div>
      )}
      <Notice>{t("problemRule")}</Notice>
    </section>
  );
}
