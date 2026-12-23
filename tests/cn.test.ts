import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cn as full } from "cn";
import { expect, it } from "vitest";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";

// The shipped tables only know the classes we use. If they fall behind the
// code, styles break without an error, so compare them with the full set.
it("merges every class in the code like the full version does", () => {
  const strings = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .flatMap((file) =>
      [...readFileSync(join("src", file), "utf8").matchAll(/"([^"\n]*\b[a-z]+-[^"\n]*)"/g)].map(
        (match) => match[1],
      ),
    );
  expect(strings.length).toBeGreaterThan(300);
  const bases = [
    buttonVariants(),
    buttonVariants({ variant: "outline", size: "sm" }),
    "bg-wash mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 rounded-lg border-2 px-4 pt-2 pb-4 text-sm font-bold",
  ];
  for (const base of bases) {
    for (const classes of new Set(strings)) {
      expect(cn(base, classes), classes).toBe(full(base, classes));
    }
  }
});
