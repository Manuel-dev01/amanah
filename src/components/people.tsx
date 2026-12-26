"use client";

import { useMemo, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { drawFace, drawPeople, INK, type PeopleDrawing } from "@/lib/people";

function Fills({ fills }: { fills: PeopleDrawing["fills"] }) {
  return fills.map((path, i) => path && <path key={i} d={path} fill={INK.spots[i]} />);
}

function Drawing({ drawing }: { drawing: PeopleDrawing }) {
  const { lineWidth, thinWidth, signs, added } = drawing;
  const pen = {
    fill: "none",
    stroke: INK.line,
    strokeLinejoin: "round",
    strokeLinecap: "round",
  } as const;
  return (
    <>
      <Fills fills={drawing.fills} />
      <path d={drawing.line} strokeWidth={lineWidth} {...pen} />
      <path d={drawing.eyes} fill={INK.line} />
      <path d={drawing.mouths} strokeWidth={thinWidth} {...pen} />
      {signs && (
        <>
          <path d={signs.poles} strokeWidth={lineWidth} {...pen} />
          <path d={signs.boxes} fill={INK.problem} stroke="#fff" strokeWidth={1.5} />
          <path d={signs.marks} fill="#fff" />
        </>
      )}
      {added && (
        <>
          <g className="line-pop">
            <Fills fills={added.fills} />
            <path d={added.eyes} fill={INK.line} />
            <path d={added.mouths} strokeWidth={thinWidth} {...pen} />
          </g>
          <path
            className="line-draw"
            pathLength={1}
            d={added.line}
            strokeWidth={lineWidth}
            {...pen}
          />
        </>
      )}
    </>
  );
}

/**
 * A trading record as a line of people: one for each buyer who says it arrived,
 * and one with a sign for each reported problem. The words always sit beside it,
 * so nobody has to count.
 */
export function People({
  count,
  problems = 0,
  fresh = false,
  perRow,
  width = 328,
  maxRadius,
  label,
  className,
  children,
}: {
  count: number;
  problems?: number;
  /** Draws the newest buyer on. Only when someone really has joined. */
  fresh?: boolean;
  perRow?: number;
  width?: number;
  maxRadius?: number;
  /** Replaces the usual description when the drawing makes another point. */
  label?: string;
  className?: string;
  /** Anything drawn on top, in the same units. */
  children?: ReactNode;
}) {
  const t = useTranslations("Trust");
  const all = count + problems;
  const drawing = useMemo(
    () =>
      drawPeople(all, {
        perRow: perRow ?? (all < 9 ? 6 : 8),
        width,
        problems,
        fresh,
        maxRadius,
      }),
    [all, perRow, width, problems, fresh, maxRadius],
  );
  return (
    <svg
      viewBox={drawing.viewBox}
      role="img"
      aria-label={
        label ??
        t("drawing", { count }) + (problems ? ` ${t("problems", { count: problems })}.` : "")
      }
      className={cn("block h-auto w-full overflow-visible", className)}
    >
      <Drawing drawing={drawing} />
      {children}
    </svg>
  );
}

/** A face inside another drawing, centred on a point. */
export function FaceMark({
  name,
  x,
  y,
  size,
}: {
  name: string;
  x: number;
  y: number;
  size: number;
}) {
  const drawing = useMemo(() => drawFace(name), [name]);
  return (
    <>
      <circle cx={x} cy={y} r={size / 2} fill="var(--color-wash)" />
      <svg x={x - size / 2} y={y - size / 2} width={size} height={size} viewBox={drawing.viewBox}>
        <Drawing drawing={drawing} />
      </svg>
    </>
  );
}

/** The drawing beside a name. Decoration: the name is always next to it. */
export function Face({ name, className }: { name: string; className?: string }) {
  const drawing = useMemo(() => drawFace(name), [name]);
  return (
    <span
      className={cn(
        "bg-wash flex size-13 shrink-0 items-end justify-center overflow-hidden rounded-[28%]",
        className,
      )}
    >
      <svg viewBox={drawing.viewBox} aria-hidden className="block size-full">
        <Drawing drawing={drawing} />
      </svg>
    </span>
  );
}
