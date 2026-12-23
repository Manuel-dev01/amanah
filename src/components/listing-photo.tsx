import { cn } from "@/lib/cn";
import type { ListingView } from "@/lib/listings/service";
import { Icon } from "./icons";

const TINTS = ["bg-[#ffe0d9]", "bg-[#dcf5ec]", "bg-[#e3ebff]"];

/** The seller's photo, or a tinted tile when they added none. Decorative: the title is beside it. */
export function ListingPhoto({
  item,
  tint = 0,
  className,
}: {
  item: ListingView;
  tint?: number;
  className?: string;
}) {
  if (!item.hasPhoto) {
    return (
      <span
        className={cn(
          "text-line grid size-14 shrink-0 place-items-center rounded-lg",
          TINTS[tint % TINTS.length],
          className,
        )}
      >
        <Icon name="things" className="size-1/2" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- already small, served by us
    <img
      src={`/api/listings/${item.id}/photo`}
      alt=""
      width={80}
      height={80}
      loading="lazy"
      className={cn("size-14 shrink-0 rounded-lg object-cover", className)}
    />
  );
}
