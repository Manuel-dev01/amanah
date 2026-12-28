"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { reachPiBrowser } from "@/lib/client/pi-net";
import { insidePiHost } from "@/lib/pi/sdk";
import { CopyButton } from "../copy-button";
import { QrCode } from "../qr-code";
import { Button, buttonVariants } from "../ui/button";

const Way = createContext<{ show: () => void; url: string }>({ show: () => {}, url: "/" });

/**
 * The way into Pi Browser. On a phone the button is a link to our pinet.com
 * address, which opens there by itself. A computer gets a code to scan.
 */
export function OpenInPi({
  url,
  words,
  children,
}: {
  url: string;
  words: { title: string; scan: string; address: string; close: string };
  children: ReactNode;
}) {
  const address = url.replace(/^https?:\/\//, "");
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
    <Way value={{ show, url }}>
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
            <div className="hidden w-36 shrink-0 overflow-hidden rounded-lg pointer-fine:block">
              <QrCode value={url} label={words.scan} />
            </div>
            <div className="min-w-0 flex-[1_1_20rem]">
              <p className="display text-2xl">{words.scan}</p>
              <p className="mt-1">{words.title}</p>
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
    </Way>
  );
}

export function OpenButton({
  variant,
  size,
  className,
  children,
}: Parameters<typeof buttonVariants>[0] & { children: ReactNode }) {
  const { show, url } = useContext(Way);
  function open(event: MouseEvent) {
    // On PiNet itself, Pi offers the download. A link to the same place wouldn't.
    if (insidePiHost()) {
      event.preventDefault();
      reachPiBrowser().then((where) => where !== "offered" && show());
    } else if (matchMedia("(pointer: fine)").matches) {
      event.preventDefault();
      show();
    }
  }
  return (
    <a href={url} onClick={open} className={buttonVariants({ variant, size, className })}>
      {children}
    </a>
  );
}
