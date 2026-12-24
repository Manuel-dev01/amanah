import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import en from "../messages/en.json";
import hi from "../messages/hi.json";
import id from "../messages/id.json";
import ko from "../messages/ko.json";
import pcm from "../messages/pcm.json";
import tl from "../messages/tl.json";
import vi from "../messages/vi.json";
import { locales, type Locale } from "@/i18n/routing";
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

const translations: Record<Exclude<Locale, "en">, Tree> = { pcm, vi, id, tl, ko, hi };

it("covers every language on offer", () => {
  expect(["en", ...Object.keys(translations)]).toEqual([...locales]);
});

describe.each(Object.entries(translations) as [Locale, Tree][])(
  "%s messages",
  (locale, messages) => {
    const english = new Map(flatten(en));
    const translated = new Map(flatten(messages));

    it("has exactly the English keys", () => {
      expect([...translated.keys()].sort()).toEqual([...english.keys()].sort());
    });

    // In Filipino "one" includes 23, in Hindi and Pidgin it includes 0.
    it("says =1 when it means exactly one", () => {
      for (const [key, text] of translated) expect(text, key).not.toMatch(/\bone \{/);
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
  },
);

// The example has to work with the basic check alone, when the AI is away.
it.each(Object.entries({ en, pcm, vi, id, tl, ko, hi }))(
  "the %s Shield example reads as a scam",
  (_, messages) => {
    expect(verdictFromRules(runRules(messages.Shield.example))).toBe("likely_scam");
  },
);
