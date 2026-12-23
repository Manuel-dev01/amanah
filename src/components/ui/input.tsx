import type { ComponentProps } from "react";
import { cn } from "cn";

export const fieldClass =
  "w-full rounded-lg border border-input bg-card px-4 text-base text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(fieldClass, "min-h-12", className)} {...props} />;
}
