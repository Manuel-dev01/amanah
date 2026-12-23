import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "./icons";

const tones = { info: "bg-wash", care: "bg-problem-wash" };

/** A quiet panel for something worth knowing before the next step. */
export function Notice({
  tone = "info",
  live = false,
  className,
  children,
}: {
  tone?: keyof typeof tones;
  /** Announce it when it appears. */
  live?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role={live ? "status" : undefined}
      className={cn("rounded-xl px-3.5 py-3 text-sm", tones[tone], className)}
    >
      {children}
    </div>
  );
}

/** What went wrong and what to do, right beside where it happened. */
export function ErrorLine({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="text-problem flex gap-2.5 text-sm font-semibold">
      <Icon name="warning" className="size-5.5" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
