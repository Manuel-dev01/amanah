import type { ListingView } from "@/lib/listings/service";

export function ListingPhoto({ item, alt }: { item: ListingView; alt: string }) {
  if (!item.hasPhoto) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- already small, served by us
    <img
      src={`/api/listings/${item.id}/photo`}
      alt={alt}
      width={80}
      height={80}
      loading="lazy"
      className="size-20 shrink-0 rounded-lg object-cover"
    />
  );
}
