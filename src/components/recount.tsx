"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { lookUp, openThem, recount, type Recount as Counted } from "@/lib/client/recount";
import type { OpenSale } from "@/lib/trust/sales";
import { Icon, ProblemSign } from "./icons";
import { ErrorLine } from "./notice";
import { Button } from "./ui/button";

type Found = "looking" | "found" | "missing" | "unreachable";
interface Line {
  sale: OpenSale;
  found: Found;
  from?: string;
  to?: string;
}

/**
 * "Check it yourself": the reader's phone counts the buyers again, picks a few
 * sales at random and asks Pi's own server whether those payments happened.
 */
export function Recount({ name }: { name: string }) {
  const t = useTranslations("Check");
  const format = useFormatter();
  const [state, setState] = useState<"idle" | "busy" | "failed" | "done">("idle");
  const [counted, setCounted] = useState<Counted | null>(null);
  const [lines, setLines] = useState<Line[]>([]);

  async function check() {
    setState("busy");
    setCounted(null);
    setLines([]);
    try {
      const result = await recount(name);
      setCounted(result);
      const { picked } = result;
      if (picked.length > 0) {
        setLines(picked.map((sale) => ({ sale, found: "looking" })));
        const opened = await openThem(name, picked);
        const used = new Set<string>();
        // One after another, so that people can watch and Pi's server isn't flooded.
        for (const sale of picked) {
          let line: Line;
          try {
            const payment = await lookUp(sale, opened.get(sale.key));
            const real = payment !== null && !used.has(payment.tx);
            if (payment) used.add(payment.tx);
            line = {
              sale,
              found: real ? "found" : "missing",
              from: payment?.from,
              to: payment?.to,
            };
          } catch (error) {
            console.warn("[recount]", error);
            line = { sale, found: "unreachable" };
          }
          setLines((old) => old.map((one) => (one.sale.key === sale.key ? line : one)));
        }
      }
      setState("done");
    } catch (error) {
      console.warn("[recount]", error);
      setState("failed");
    }
  }

  const found = lines.filter((line) => line.found === "found");
  const wallets = new Set(found.map(({ from }) => from)).size;
  const into = new Set(found.map(({ to }) => to));
  const missing = lines.some((line) => line.found === "missing");
  const unreachable = lines.some((line) => line.found === "unreachable");
  return (
    <section className="page flex flex-col items-start gap-3">
      <h2 className="text-3xl">{t("title")}</h2>
      <p className="max-w-[40em] text-lg text-pretty">{t("body")}</p>
      <div role="status" className="flex w-full max-w-[40em] flex-col gap-2.5">
        {counted?.agrees && (
          <p className="flex items-start gap-3 text-xl font-bold">
            <Icon name="check" className="mt-0.5 size-7" />
            <span className="min-w-0">{t("counted", { count: counted.buyers })}</span>
          </p>
        )}
        {counted && counted.picked.length === 0 && <p>{t("noneOpen")}</p>}
        {lines.length > 0 && counted && (
          <>
            <p className="font-semibold">
              {t("picked", { count: lines.length, all: counted.canOpen })}
            </p>
            <ol className="flex flex-col border-t">
              {lines.map(({ sale, found, from }, i) => (
                <li key={sale.key} className="flex min-h-12 items-center gap-3 border-b py-2">
                  {found === "found" ? (
                    <Icon name="check" className="size-6" />
                  ) : found === "looking" ? (
                    <span aria-hidden className="border-line size-6 rounded-full border-3" />
                  ) : (
                    <ProblemSign className="size-6" />
                  )}
                  <span className="min-w-0 flex-1 break-words">
                    {t(`line.${found}`, {
                      number: i + 1,
                      month: format.dateTime(new Date(`${sale.month}-15T12:00:00Z`), {
                        month: "long",
                        year: "numeric",
                      }),
                      end: from?.slice(-6) ?? "",
                    })}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
        {state === "done" && found.length > 0 && !missing && !unreachable && (
          <p className="text-lg font-bold">
            {t("allThere", { count: found.length, wallets })}{" "}
            {into.size === 1 && t("into", { end: [...into][0]!.slice(-6), name })}
          </p>
        )}
        {state === "done" && <p className="text-soft text-sm">{t("limits")}</p>}
      </div>
      {counted && !counted.agrees && (
        <ErrorLine>{t("differs", { count: counted.buyers })}</ErrorLine>
      )}
      {missing && <ErrorLine>{t("notThere")}</ErrorLine>}
      {(state === "failed" || (unreachable && state === "done")) && (
        <ErrorLine>{t("failed")}</ErrorLine>
      )}
      <Button variant="outline" onClick={check} disabled={state === "busy"}>
        {t(state === "busy" ? "busy" : state === "done" ? "again" : "start")}
      </Button>
    </section>
  );
}
