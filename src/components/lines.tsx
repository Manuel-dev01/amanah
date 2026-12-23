import { cn } from "@/lib/cn";

const WAVES = "q7 22 14 0q7 -22 14 0";

/**
 * What the pen does says how things stand. Flat: nothing found, or nothing yet.
 * Wavy: careful. Tangled: a scam. Broken: something expired or failed.
 */
const SHAPES = {
  flat: "M4 30H116",
  wavy: `M4 30${WAVES.repeat(4)}`,
  broken: "M4 30h34M50 18l-6 24M62 18l-6 24M74 30h42",
  tangled:
    "M4 30L22 31 27 33 29 35 30 37 29 38 29 39 28 40 28 39 30 38 32 36 34 34 36 32 38 30 38 28 38 27 36 26 34 25 32 24 29 24 28 25 27 26 29 26 32 27 38 27 44 27 51 27 58 26 64 25 68 24 71 23 72 22 71 21 68 20 65 21 62 22 60 24 59 26 59 29 60 33 62 37 65 41 67 44 68 48 68 50 65 51 61 52 55 51 48 49 41 45 34 41 30 36 28 31 28 26 31 21 36 17 43 14 50 11 56 10 62 10 65 11 67 13 67 15 66 18 64 22 62 25 61 28 61 31 64 33 68 34 73 35 78 35 84 35 87 34 89 33 88 33 85 33 79 33 71 34 62 35 53 36 46 38 40 40 37 42 36 44 38 45 41 45 45 45 49 43 52 40 54 37 54 32 52 28 50 23 47 18 44 13 43 9 44 7 47 5 52 5 59 6 67 8 75 12 83 17 88 22 92 27 92 33 90 38 85 42 79 45 72 47 66 49 61 49 57 48 56 46 56 44 57 41 59 38 61 35 62 33 62 31 59 30 56 29 51 29 45 29 40 29 36 30 34 30 35 30 38 30 43 29 50 28 58 26 66 24 72 22 78 20 81 18 83 16 82 15 80 15 77 16 75 17 73 20 72 23 72 27 74 31 76 35 79 39 82 43 84 46 84 48 82 48 79 48 75 48 70 46 64 43 60 40 56 36 54 33 54 29 56 26 60 24 65 22 70 21 75 20 79 21 82 21 84 22 85 24 86 25 86 26 87 28 88 28 90 29 93 29 96 30 100 30 105 29 109 30 116 30",
};
export type LineShape = keyof typeof SHAPES;

export function LineDrawing({ shape, className }: { shape: LineShape; className?: string }) {
  return (
    <svg viewBox="0 0 120 60" aria-hidden className={cn("block w-35 max-w-full", className)}>
      <path
        d={SHAPES[shape]}
        fill="none"
        stroke={shape === "tangled" ? "var(--color-problem)" : "var(--color-line)"}
        strokeWidth="3.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Draws itself three times, then rests. The words beside it carry the wait. */
export function BusyLine() {
  return (
    <svg viewBox="0 0 328 76" aria-hidden className="block w-full">
      <path
        className="line-draw line-draw-loop"
        pathLength={1}
        d="M4 60H120c40 0 40-46 10-46s-30 46 30 46H324"
        fill="none"
        stroke="var(--color-line)"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** How far along something is, from 0 to 1, as a dot travelling the line. */
export function ProgressLine({ at }: { at: number }) {
  const x = 10 + 308 * Math.min(1, Math.max(0, at));
  return (
    <svg viewBox="0 0 328 22" aria-hidden className="block w-full">
      <path d="M10 11H318" stroke="var(--color-rule)" strokeWidth="4" strokeLinecap="round" />
      <path d={`M10 11H${x}`} stroke="var(--color-line)" strokeWidth="4" strokeLinecap="round" />
      <circle cx={x} cy="11" r="8" fill="var(--color-ink)" />
    </svg>
  );
}

export function DrawnTick({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("block size-14 shrink-0", className)}>
      <path
        className="line-draw"
        pathLength={1}
        d="M4 13l5.5 5.5L20 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
