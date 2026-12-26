"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Lookup } from "@/lib/shield/lookup";
import type { WhoResult } from "@/lib/shield/who";
import { Screen } from "./frame";
import { LineDrawing, type LineShape } from "./lines";
import { Notice } from "./notice";
import { PersonHead, ProblemDetails, Record } from "./record";
import { Button, buttonVariants } from "./ui/button";

/** What Amanah knows about one Pi name or wallet address. */
export function ShieldWho({
  who,
  result,
  onBack,
  onAnother,
}: {
  who: Lookup;
  result: WhoResult;
  onBack: () => void;
  onAnother: () => void;
}) {
  const t = useTranslations("Shield");
  const trust = useTranslations("Trust");
  const [problem, setProblem] = useState(false);

  if (problem && result.kind === "record") {
    return (
      <Screen arrive title={trust("aboutProblem")} onBack={() => setProblem(false)}>
        <ProblemDetails trust={result.trust} />
      </Screen>
    );
  }
  const frame = (primary: ReactNode, children: ReactNode) => (
    <Screen
      arrive
      title={t("title")}
      onBack={onBack}
      actions={
        <>
          {primary}
          <Button variant="link" size="sm" onClick={onAnother}>
            {t("another")}
          </Button>
        </>
      }
    >
      {children}
    </Screen>
  );
  const scan = (
    <Link href="/scan" className={buttonVariants()}>
      {t("scanSeller")}
    </Link>
  );

  if (result.kind === "record") {
    const name = result.trust.username;
    return frame(
      <Link href={`/u/${name}`} className={buttonVariants()}>
        {t("fullRecord")}
      </Link>,
      <>
        <PersonHead trust={result.trust} />
        <Record trust={result.trust} onProblem={() => setProblem(true)} />
        {result.circle && (
          <Notice tone="care" className="font-semibold">
            {t("circle")}
          </Notice>
        )}
        {!result.trust.walletLinked && <Notice>{t("whoUnlinked", { name })}</Notice>}
        <Notice>
          <h2 className="text-soft font-sans text-sm font-bold tracking-normal">{t("next")}</h2>
          <p className="font-semibold break-words">
            {"name" in who ? t("whoReally", { name }) : t("whoWallet", { name })}
          </p>
        </Notice>
      </>,
    );
  }

  const name = "name" in who ? who.name : null;
  const [shape, title, body]: [LineShape, string, string] =
    result.kind === "private"
      ? [
          "flat",
          result.name ? trust("privateTitle", { name: result.name }) : t("walletPrivate"),
          t("privateBody"),
        ]
      : result.kind === "typed"
        ? ["wavy", t("walletTyped"), t("walletTypedBody")]
        : result.kind === "not_a_wallet"
          ? ["broken", t("walletWrong"), t("walletWrongBody")]
          : ["broken", name ? t("nameNone", { name }) : t("walletNone"), t("noneBody")];
  return frame(
    scan,
    <>
      <LineDrawing shape={shape} className="w-31" />
      <h1 className="text-3xl break-words">{title}</h1>
      <p className="text-lg">{body}</p>
      {!name && (
        <p className="text-soft text-sm break-all">{"wallet" in who ? who.wallet : null}</p>
      )}
      <Notice>
        <h2 className="text-soft font-sans text-sm font-bold tracking-normal">{t("next")}</h2>
        <p className="text-lg font-semibold">{t("nextStep.caution")}</p>
      </Notice>
    </>,
  );
}
