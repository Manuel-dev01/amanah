"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { CopyButton } from "../copy-button";
import { Button } from "../ui/button";

const Show = createContext<() => void>(() => {});

/** Tells people with another browser how to get in, without sending them away. */
export function OpenInPi({
  address,
  words,
  children,
}: {
  address: string;
  words: { title: string; address: string; close: string };
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);

  function show() {
    opener.current = document.activeElement;
    setOpen(true);
  }
  function close() {
    setOpen(false);
    if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
  }
  return (
    <Show value={show}>
      {children}
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={words.title}
          tabIndex={-1}
          onKeyDown={(event) => event.key === "Escape" && close()}
          className="bg-ink fixed inset-x-0 bottom-0 z-20 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white outline-none"
        >
          <div className="wide-page flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
            <div className="min-w-0 flex-[1_1_20rem]">
              <p className="display text-2xl">{words.title}</p>
              <p className="mt-1 text-xl font-bold break-all">{address}</p>
            </div>
            <div className="flex gap-2.5">
              <CopyButton text={address} label={words.address} />
              <Button
                variant="outline"
                size="sm"
                className="hover:text-ink border-white bg-transparent text-white hover:bg-white"
                onClick={close}
              >
                {words.close}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Show>
  );
}

export function OpenButton(props: Omit<ComponentProps<typeof Button>, "onClick">) {
  const show = useContext(Show);
  return <Button {...props} onClick={show} />;
}
