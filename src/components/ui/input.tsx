import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const fieldClass =
  "w-full border-3 border-line bg-white px-3.5 text-ink placeholder:text-soft/70 aria-invalid:border-problem";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(fieldClass, "min-h-14 rounded-xl py-2 text-xl font-semibold", className)}
      {...props}
    />
  );
}
