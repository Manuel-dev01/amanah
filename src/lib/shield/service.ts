import "server-only";
import { LANGUAGE_IN_ENGLISH } from "@/i18n/languages";
import type { Locale } from "@/i18n/routing";
import { createHash } from "node:crypto";
import { and, desc, eq, gt, lt, ne } from "drizzle-orm";
import { aiConfigured } from "@/lib/ai";
import { withinLimit } from "@/lib/api/rate-limit";
import { schema, type Db } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { findUserByUsername, publicTrust } from "@/lib/trust/service";
import { assessWithAi, type ShieldImage } from "./ai";
import { hidePersonal } from "./personal";
import { redactSecrets } from "./redact";
import { runRules, verdictFromRules, type RuleCode, type Verdict } from "./rules";

const { scamChecks } = schema;
const CACHE_MS = 7 * 86_400_000;
export const DAILY_AI_CHECKS = 20;

export interface ShieldResult {
  /** "unchecked" when only screenshots were given and no AI could read them. */
  verdict: Verdict | "unchecked";
  /** Pattern codes; the client has translated text for each. */
  ruleCodes: RuleCode[];
  /** Written by the AI in the user's language. Empty when only rules ran. */
  reasons: string[];
  nextStep: string | null;
  source: "rules" | "ai";
  /** Why the AI didn't run, so the UI can be honest about it. */
  aiSkipped: "clear_pattern" | "not_asked" | "signed_out" | "daily_limit" | "unavailable" | null;
  redacted: boolean;
  /** Phone numbers, emails or street addresses were hidden from the AI. */
  hidden: boolean;
}

export interface CheckRequest {
  text: string;
  images: ShieldImage[];
  locale: Locale;
  counterparty?: string;
  /** They agreed to send this to the AI. Without it nothing leaves Amanah. */
  askAi?: boolean;
}

/** After a week only the verdict and the tricks stay, for the public totals. */
export async function forgetOldReasons(db: Db, now = new Date()) {
  await db
    .update(scamChecks)
    .set({ reasons: [], nextStep: "" })
    .where(
      and(
        lt(scamChecks.createdAt, new Date(now.getTime() - CACHE_MS)),
        ne(scamChecks.nextStep, ""),
      ),
    );
}

const STRICTNESS: Record<Verdict, number> = { safe: 0, caution: 1, likely_scam: 2 };

export async function checkForScam(
  db: Db,
  viewer: User | null,
  request: CheckRequest,
  assess: typeof assessWithAi = assessWithAi,
): Promise<ShieldResult> {
  const { text, redacted } = redactSecrets(request.text);
  const hits = runRules(text);
  const rulesVerdict = verdictFromRules(hits);
  const base = { ruleCodes: hits.map((h) => h.code), redacted, hidden: false };
  const rulesOnly = (aiSkipped: ShieldResult["aiSkipped"]): ShieldResult => ({
    ...base,
    // The rules can't see inside a screenshot, so silence is not an all-clear.
    verdict: rulesVerdict === "safe" && request.images.length > 0 ? "unchecked" : rulesVerdict,
    reasons: [],
    nextStep: null,
    source: "rules",
    aiSkipped,
  });

  const hash = (...parts: unknown[]) =>
    createHash("sha256").update(JSON.stringify(parts)).digest("hex");
  // Kept for the public weekly totals. Signed-in people only, so that nobody
  // can invent a wave of scams from a script.
  const remember = async () => {
    if (!viewer || text.trim() === "") return;
    await db.insert(scamChecks).values({
      userId: viewer.id,
      contentHash: hash(text),
      verdict: rulesVerdict,
      reasons: [],
      tricks: base.ruleCodes,
      nextStep: "",
      model: "rules",
    });
  };
  // A known scam pattern needs no second opinion, and the answer is instant.
  if (rulesVerdict === "likely_scam") {
    await remember();
    return rulesOnly("clear_pattern");
  }
  if (!viewer) return rulesOnly("signed_out");
  if (!request.askAi) {
    await remember();
    return rulesOnly("not_asked");
  }
  if (!aiConfigured()) return rulesOnly("unavailable");

  const other = request.counterparty ? await findUserByUsername(db, request.counterparty) : null;
  const trust = other?.recordPublicAt ? await publicTrust(db, other) : null;
  const record = trust
    ? `${trust.walletLinked ? "Wallet linked" : "No linked wallet"}. ${trust.explanation}`
    : null;

  // The phone did this already. Older versions of the app didn't.
  const toSend = hidePersonal(text);
  const answered = { ...base, hidden: toSend.hidden };
  const contentHash = hash(
    toSend.text,
    request.images.map((i) => i.data),
    request.locale,
    record,
  );

  const [cached] = await db
    .select()
    .from(scamChecks)
    .where(
      and(
        eq(scamChecks.contentHash, contentHash),
        gt(scamChecks.createdAt, new Date(Date.now() - CACHE_MS)),
        ne(scamChecks.model, "rules"),
      ),
    )
    .orderBy(desc(scamChecks.createdAt))
    .limit(1);
  if (cached) {
    return {
      ...answered,
      verdict: cached.verdict,
      reasons: cached.reasons,
      nextStep: cached.nextStep,
      source: "ai",
      aiSkipped: null,
    };
  }

  if (!(await withinLimit(`shield:${viewer.id}`, DAILY_AI_CHECKS, 86_400))) {
    return rulesOnly("daily_limit");
  }

  const opinion = await assess({
    text: toSend.text,
    images: request.images,
    language: LANGUAGE_IN_ENGLISH[request.locale],
    ruleHits: hits,
    counterparty: record,
  });
  if (!opinion) return rulesOnly("unavailable");

  // The AI may be stricter than the rules but never talk a match away, which
  // also limits what instructions hidden in a pasted message can achieve.
  const verdict =
    STRICTNESS[opinion.verdict] >= STRICTNESS[rulesVerdict] ? opinion.verdict : rulesVerdict;

  // This answer replaces the basic one, so the message counts once.
  await db
    .delete(scamChecks)
    .where(
      and(
        eq(scamChecks.userId, viewer.id),
        eq(scamChecks.contentHash, hash(text)),
        eq(scamChecks.model, "rules"),
      ),
    );
  await db.insert(scamChecks).values({
    userId: viewer.id,
    contentHash,
    verdict,
    reasons: opinion.reasons,
    tricks: [...new Set([...base.ruleCodes, ...opinion.tricks])],
    nextStep: opinion.nextStep,
    model: opinion.model,
    inputTokens: opinion.inputTokens,
    outputTokens: opinion.outputTokens,
  });
  return {
    ...answered,
    verdict,
    reasons: opinion.reasons,
    nextStep: opinion.nextStep,
    source: "ai",
    aiSkipped: null,
  };
}
