import type { ComponentProps } from "react";
import { cn } from "cn";
import { fieldClass } from "./input";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(fieldClass, "min-h-32 py-3", className)} {...props} />;
}
