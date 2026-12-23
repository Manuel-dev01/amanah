import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import en from "../messages/en.json";
import id from "../messages/id.json";
import vi from "../messages/vi.json";
import { runRules, verdictFromRules } from "@/lib/shield/rules";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[prefix + key, value] as [string, string]]
      : flatten(value, `${prefix}${key}.`),
  );
}

const placeholders = (text: string) =>
  [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort();

describe.each<["vi" | "id", Tree]>([
  ["vi", vi],
  ["id", id],
])("%s messages", (locale, messages) => {
  const english = new Map(flatten(en));
  const translated = new Map(flatten(messages));

  it("has exactly the English keys", () => {
    expect([...translated.keys()].sort()).toEqual([...english.keys()].sort());
  });

  it("uses the same placeholders, and every message formats", () => {
    const t = createTranslator({
      locale,
      messages: messages as Record<string, unknown>,
      onError: (error) => {
        throw error;
      },
    }) as (key: string, values: Record<string, string | number>) => string;
    for (const [key, text] of translated) {
      const names = placeholders(text);
      expect(names, key).toEqual(placeholders(english.get(key)!));
      expect(t(key, Object.fromEntries(names.map((n) => [n, 2]))), key).not.toBe("");
    }
  });
});

// The example has to work with the basic check alone, when the AI is away.
it.each(Object.entries({ en, vi, id }))("the %s Shield example reads as a scam", (_, messages) => {
  expect(verdictFromRules(runRules(messages.Shield.example))).toBe("likely_scam");
});
