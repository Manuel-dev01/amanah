import "server-only";
import { z } from "zod";

const URL = "https://api.deepseek.com/chat/completions";
/** The DeepSeek model that also reads pictures. */
export const MODEL = "deepseek-flash";

/** "quick" answers straight away; "careful" thinks first, for doubtful cases. */
export type Depth = "quick" | "careful";

const DEPTHS = {
  quick: { thinking: { type: "disabled" }, max_tokens: 1500, timeout: 15_000 },
  careful: {
    thinking: { type: "enabled" },
    reasoning_effort: "high",
    max_tokens: 12_000,
    timeout: 60_000,
  },
} as const;

export interface AiImage {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  data: string;
}

export interface AiAnswer<T> {
  output: T;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export function aiConfigured(): boolean {
  return Boolean(process.env.DEEPSEEK_API_KEY);
}

const completion = z.object({
  model: z.string(),
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullable(),
        message: z.object({ content: z.string().nullable() }),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }),
});

/**
 * One question, one answer in a fixed shape. Returns null when there is no
 * usable answer for any reason, so every caller must have a plan without AI.
 */
export async function askAi<S extends z.ZodType>(
  request: { depth: Depth; system: string; text: string; images?: AiImage[]; schema: S },
  send: typeof fetch = fetch,
): Promise<AiAnswer<z.infer<S>> | null> {
  const { depth, system, text, images = [], schema } = request;
  const { timeout, ...settings } = DEPTHS[depth];
  // DeepSeek promises valid JSON but not a particular shape, so the shape goes
  // in the instructions and the answer is checked here.
  const shape = JSON.stringify(z.toJSONSchema(schema));
  const body = JSON.stringify({
    model: MODEL,
    ...settings,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `${system}\n\nAnswer with one json object and nothing else. It must match this JSON Schema:\n${shape}`,
      },
      {
        role: "user",
        content: [
          ...images.map((image) => ({
            type: "image_url",
            image_url: { url: `data:${image.mediaType};base64,${image.data}` },
          })),
          { type: "text", text },
        ],
      },
    ],
  });

  const signal = AbortSignal.timeout(timeout);
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await send(URL, {
        method: "POST",
        headers: {
          authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
          "content-type": "application/json",
        },
        body,
        signal,
      });
      if (!response.ok) {
        // Never log the body: it can repeat what the person sent.
        console.error(`[ai] ${depth} failed`, response.status);
        if (response.status !== 429 && response.status < 500) return null;
        continue;
      }
      const { model, choices, usage } = completion.parse(await response.json());
      const [{ finish_reason, message }] = choices;
      if (finish_reason === "content_filter") return null;
      if (finish_reason !== "stop") throw new Error(`stopped: ${finish_reason}`);
      return {
        output: schema.parse(JSON.parse(message.content ?? "")),
        model: `${model}/${depth}`,
        inputTokens: usage.prompt_tokens,
        outputTokens: usage.completion_tokens,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.name : "unknown";
      console.error(`[ai] ${depth} gave no usable answer`, reason);
      if (signal.aborted) return null;
    }
  }
  return null;
}

/** Stops untrusted text from closing the tag that marks it as untrusted. */
export const fence = (tag: string, text: string) =>
  `<${tag}>\n${text.replaceAll(new RegExp(`</?${tag}>`, "gi"), "")}\n</${tag}>`;
