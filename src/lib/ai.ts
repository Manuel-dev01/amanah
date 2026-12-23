import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const SMALL_MODEL = "claude-haiku-5-5";
export const LARGE_MODEL = "claude-opus-5-6";

export interface AiAnswer<T> {
  output: T;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export function aiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

/**
 * One question, one answer in a fixed shape. Returns null when there is no
 * usable answer for any reason, so every caller must have a plan without AI.
 */
export async function askClaude<S extends z.ZodType>(
  request: {
    model: typeof SMALL_MODEL | typeof LARGE_MODEL;
    system: string;
    content: Anthropic.Beta.BetaContentBlockParam[];
    schema: S;
  },
  client: Anthropic = new Anthropic(),
): Promise<AiAnswer<z.infer<S>> | null> {
  const { model, system, content, schema } = request;
  const large = model === LARGE_MODEL;
  try {
    const response = await client.beta.messages.parse(
      {
        model,
        max_tokens: large ? 8000 : 3000,
        system,
        messages: [{ role: "user", content }],
        output_config: { effort: large ? "medium" : "low", format: betaZodOutputFormat(schema) },
        // Scam texts can trip safety classifiers. Let the API re-run a declined
        // request on another model instead of leaving the person without an answer.
        ...(large
          ? { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const }
          : {}),
      },
      { timeout: large ? 45_000 : 15_000, maxRetries: 1 },
    );
    if (response.stop_reason !== "end_turn" || !response.parsed_output) return null;
    return {
      output: response.parsed_output as z.infer<S>,
      model: response.model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      console.error(`[ai] ${model} failed`, error.status, error.message);
    } else {
      console.error(`[ai] ${model} returned unusable output`, error);
    }
    return null;
  }
}

/** Stops untrusted text from closing the tag that marks it as untrusted. */
export const fence = (tag: string, text: string) =>
  `<${tag}>\n${text.replaceAll(new RegExp(`</?${tag}>`, "gi"), "")}\n</${tag}>`;
