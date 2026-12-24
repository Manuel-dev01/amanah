"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { Icon, type IconName } from "./icons";
import { OfflineBar } from "./states";

const column = "mx-auto flex w-full max-w-lg flex-1 flex-col";

/**
 * One step of a task: back at the top, the thing to read in the middle, the
 * thing to press at the bottom where a thumb reaches.
 */
export function Screen({
  title,
  onBack,
  actions,
  arrive = false,
  heading = false,
  className,
  children,
}: {
  title: string;
  /** Goes to the previous page when left out. */
  onBack?: () => void;
  actions?: ReactNode;
  /** Set on screens that replace another without a page change. */
  arrive?: boolean;
  /** The title is the page's main heading, because the body has none. */
  heading?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const t = useTranslations("Common");
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!arrive) return;
    window.scrollTo(0, 0);
    ref.current?.focus({ preventScroll: true });
  }, [arrive]);

  const Title = heading ? "h1" : "p";
  const goBack = () => (window.history.length > 1 ? router.back() : router.push("/"));
  return (
    <div ref={ref} tabIndex={arrive ? -1 : undefined} className={cn(column, "outline-none")}>
      <header className="flex min-h-13 items-center pt-1 pr-4 pl-1">
        <button
          type="button"
          onClick={onBack ?? goBack}
          aria-label={t("back")}
          className="grid size-12 shrink-0 place-items-center"
        >
          <Icon name="back" />
        </button>
        <Title className="min-w-0 font-sans font-bold tracking-normal">{title}</Title>
      </header>
      <OfflineBar />
      <div className={cn("flex flex-1 flex-col gap-4 px-4 pt-2 pb-4", className)}>{children}</div>
      {actions && <Actions>{actions}</Actions>}
    </div>
  );
}

export function Actions({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "bg-background sticky bottom-0 flex flex-col gap-2 px-4 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** The heading of a main page. */
export function TabTitle({ children }: { children: ReactNode }) {
  return <h1 className="px-4 pt-3.5 text-3xl">{children}</h1>;
}

/** One of the four main pages, with the tabs underneath. */
export function TabScreen({
  header,
  className,
  children,
}: {
  header?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <>
      <div className={column}>
        {header}
        <OfflineBar />
        <div className={cn("flex flex-1 flex-col gap-4 px-4 pt-2 pb-6", className)}>{children}</div>
      </div>
      <Tabs />
    </>
  );
}

const TABS: { href: string; key: "home" | "things" | "shield" | "settings"; icon: IconName }[] = [
  { href: "/", key: "home", icon: "home" },
  { href: "/shop", key: "things", icon: "things" },
  { href: "/shield", key: "shield", icon: "message" },
  { href: "/settings", key: "settings", icon: "settings" },
];

function Tabs() {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  return (
    <nav
      aria-label={t("label")}
      className="border-line sticky bottom-0 z-10 border-t-2 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex max-w-lg px-1">
        {TABS.map(({ href, key, icon }) => {
          const active = pathname === href;
          return (
            <li key={href} className="flex min-w-min flex-auto">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className="relative flex min-h-[min(3.75rem,20vw)] flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-center text-[min(var(--text-xs),4.6vw)] leading-[1.2] font-semibold"
              >
                {active && (
                  <span className="bg-line absolute top-0 left-1/2 h-1 w-[min(2.5rem,10vw)] -translate-x-1/2 rounded-full" />
                )}
                <Icon name={icon} className="size-[min(1.5rem,8vw)]" />
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** A full-width row that opens something. */
export function rowClass(extra?: string) {
  return cn("flex min-h-14 w-full items-center gap-2.5 border-t py-1.5 text-left text-sm", extra);
}
