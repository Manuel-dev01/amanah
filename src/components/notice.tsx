import type { ReactNode } from "react";
import { cn } from "cn";

const tones = {
  info: "bg-secondary text-secondary-foreground",
  caution: "bg-caution-soft text-caution",
  danger: "bg-danger-soft text-destructive",
};

export function Notice({
  tone = "info",
  children,
  className,
  live = false,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
  live?: boolean;
}) {
  return (
    <div
      role={live ? (tone === "danger" ? "alert" : "status") : undefined}
      className={cn("rounded-lg px-4 py-3", tones[tone], className)}
    >
      {children}
    </div>
  );
}
