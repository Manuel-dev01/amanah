import { cn } from "@/lib/cn";

/** One weight, one corner, drawn to sit beside the line of people. */
const PATHS = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  share: "M12 15V4M8 8l4-4 4 4M5 13v7h14v-7",
  link: "M10 14l4-4M9 8l3-3a4 4 0 0 1 6 6l-3 3M15 16l-3 3a4 4 0 0 1-6-6l3-3",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  check: "M5 13l4.5 4.5L19 7",
  plus: "M12 5v14M5 12h14",
  warning: "M12 4L2.8 20h18.4zM12 10v4.6M12 17.2v.2",
  offline: "M4 9c5-4.5 11-4.5 16 0M7.5 13c3-2.5 6-2.5 9 0M12 17.5h.01M5 4l14 16",
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  things: "M5 8h14l1 12H4zM9 8c0-5 6-5 6 0",
  message: "M4 5h16v11H10l-5 4v-4H4z",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4.6v4.8M10 14.6v4.8",
  camera: "M4 8h4l2-3h4l2 3h4v11H4zM12 10.5a3 3 0 1 0 .01 0",
  picture: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15.5 9h.01",
  globe: "M12 4a8 8 0 1 0 .01 0M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16",
  place: "M12 21c-5-6-7-8-7-11a7 7 0 0 1 14 0c0 3-2 5-7 11zM12 8a2 2 0 1 0 .01 0",
  wallet: "M4 7h16v12H4zM4 7l11-3v3M15 13h.01",
  list: "M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01",
  bin: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  leave: "M10 5H5v14h5M14 8l4 4-4 4M9 12h9",
  invite: "M9 11a3.5 3.5 0 1 0-.01 0M3 20c0-7 12-7 12 0M19 8v6M16 11h6",
  star: "M12 4l2.4 5.2 5.6.7-4.1 3.9 1 5.6-4.9-2.8-4.9 2.8 1-5.6L4 9.9l5.6-.7z",
  close: "M6 6l12 12M18 6L6 18",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-6 shrink-0", className)}>
      <path
        d={PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** The sign a buyer holds up. Only ever used for a reported problem. */
export function ProblemSign({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-6 shrink-0", className)}>
      <rect width="24" height="24" rx="3" className="fill-problem" />
      <path d="M10.4 4.5h3.2v9.5h-3.2zM10.4 16.5h3.2v3h-3.2z" fill="#fff" />
    </svg>
  );
}
