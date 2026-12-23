import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

/** shadcn/ui button on a plain element, sized for thumbs: 48px is the minimum. */
const buttonVariants = cva(
  "inline-flex min-w-0 items-center justify-center gap-2.5 text-center leading-snug select-none disabled:pointer-events-none disabled:opacity-55 aria-disabled:opacity-55 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-3 border-line bg-line font-bold text-white hover:bg-ink hover:border-ink",
        outline: "border-3 border-line bg-white font-bold text-ink hover:bg-wash",
        danger: "border-3 border-problem bg-problem font-bold text-white",
        link: "text-line hover:text-ink font-bold underline underline-offset-4",
      },
      size: {
        default: "min-h-14 rounded-xl px-4 py-2 text-lg",
        sm: "min-h-12 rounded-lg px-4 py-1.5 text-sm",
        icon: "size-12 rounded-lg",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}

export { Button, buttonVariants };
