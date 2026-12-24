"use client";

import { useState } from "react";
import { Icon } from "../icons";
import { OpenButton } from "./open-in-pi";

/** The name, the way in, and links to the parts of the page. */
export function LandingHeader({
  links,
  words,
}: {
  links: { href: string; label: string }[];
  words: { nav: string; menu: string; open: string };
}) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-10 bg-white">
      <div className="wide-page flex min-h-16 flex-wrap items-center justify-between gap-x-1.5">
        <span className="display shrink-0 text-[clamp(1.375rem,5vw,1.875rem)] whitespace-nowrap">
          Amanah
        </span>
        <nav aria-label={words.nav} className="hidden gap-7 min-[62rem]:flex">
          {links.map(({ href, label }) => (
            <a key={href} href={href} className="flex min-h-12 items-center font-semibold">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 basis-44 items-center justify-end gap-1 min-[62rem]:flex-none">
          <OpenButton variant="outline" size="sm" className="text-line px-3 text-balance">
            {words.open}
          </OpenButton>
          <button
            type="button"
            aria-label={words.menu}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="-mr-3 grid size-12 shrink-0 place-items-center min-[62rem]:hidden"
          >
            <Icon name="list" />
          </button>
        </div>
      </div>
      {open && (
        <nav
          aria-label={words.nav}
          className="border-line border-b-3 bg-white px-5 pb-3.5 min-[62rem]:hidden"
        >
          {links.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className="flex min-h-13.5 items-center border-t text-lg font-semibold"
            >
              {label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
