import "server-only";
import { and, count, countDistinct, desc, eq, gte, sql } from "drizzle-orm";
import { schema, type Db } from "@/lib/db";
import { PI_NETWORK } from "@/lib/pi/network";
import type { RuleCode } from "./rules";

const { scamChecks, trades, disputes } = schema;
export const REPORT_DAYS = 7;
/** Below this, totals say little and could point at one person's message. */
export const MIN_CHECKS = 20;

export interface SafetyReport {
  from: Date;
  to: Date;
  /** Different messages checked by signed-in people. */
  checks: number;
  /** Null while there are too few checks to say anything. */
  found: { scams: number; careful: number; tricks: { code: RuleCode; count: number }[] } | null;
  trades: number;
  problems: number;
}

/** Totals for the last seven days. Nothing in it can lead back to a person. */
export async function safetyReport(db: Db, now = new Date()): Promise<SafetyReport> {
  const from = new Date(now.getTime() - REPORT_DAYS * 86_400_000);
  const recent = gte(scamChecks.createdAt, from);
  // By content, so sending the same message again doesn't count twice.
  const messages = countDistinct(scamChecks.contentHash);
  const [verdicts, tricks, [settled], [reported]] = await Promise.all([
    db
      .select({ verdict: scamChecks.verdict, count: messages })
      .from(scamChecks)
      .where(recent)
      .groupBy(scamChecks.verdict),
    db
      .select({ code: sql<RuleCode>`trick`, count: messages })
      .from(scamChecks)
      .innerJoin(sql`jsonb_array_elements_text(${scamChecks.tricks}) as trick`, sql`true`)
      .where(and(recent, eq(scamChecks.verdict, "likely_scam")))
      .groupBy(sql`trick`)
      .orderBy(desc(messages), sql`trick`)
      .limit(5),
    db
      .select({ count: count() })
      .from(trades)
      .where(and(eq(trades.network, PI_NETWORK), gte(trades.settledAt, from))),
    db
      .select({ count: count() })
      .from(disputes)
      .innerJoin(trades, eq(trades.id, disputes.tradeId))
      .where(and(eq(trades.network, PI_NETWORK), gte(disputes.createdAt, from))),
  ]);
  const of = (verdict: string) => verdicts.find((row) => row.verdict === verdict)?.count ?? 0;
  const checks = verdicts.reduce((sum, row) => sum + row.count, 0);
  return {
    from,
    to: now,
    checks,
    found:
      checks < MIN_CHECKS ? null : { scams: of("likely_scam"), careful: of("caution"), tricks },
    trades: settled.count,
    problems: reported.count,
  };
}
