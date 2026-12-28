import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { hasLocale } from "next-intl";
import { encode } from "uqr";
import { routing, type Locale } from "@/i18n/routing";
import { drawPeople, INK, peopleSvg, type PeopleDrawing } from "@/lib/people";

/** What the pictures people share have in common. Drawn by Satori, not a browser. */

/**
 * Each font comes in three files by alphabet, so all three are listed. The
 * Playpen ones have their GSUB table removed, because Satori can't read it.
 */
const PARTS = ["latin", "latin-ext", "vietnamese"];
const FACES = [
  { family: "Onest", file: "onest", weight: 500 },
  { family: "Onest", file: "onest", weight: 700 },
  { family: "Playpen", file: "playpen", weight: 800 },
] as const;
const stack = (family: string) => PARTS.map((part) => `${family}-${part}`).join(", ");
export const DISPLAY = {
  fontFamily: stack("Playpen"),
  fontWeight: 800,
  letterSpacing: "-0.01em",
} as const;

export const fonts = Promise.all(
  FACES.flatMap(({ family, file, weight }) =>
    PARTS.map(async (part) => ({
      name: `${family}-${part}`,
      weight,
      data: await readFile(
        path.join(process.cwd(), "src/assets/fonts", `${file}-${part}-${weight}.woff`),
      ),
    })),
  ),
);
fonts.catch(() => {}); // Reported when a request awaits it.

/** The whole sheet of paper. */
export const SHEET = {
  width: "100%",
  height: "100%",
  display: "flex",
  flexDirection: "column",
  background: "#ffffff",
  color: "#14204f",
  fontFamily: stack("Onest"),
  fontWeight: 500,
  fontSize: 36,
  lineHeight: 1.22,
} as const;
export const ROW = { display: "flex", alignItems: "center" } as const;

/** Satori can't join Hindi letters and vowel marks, so those pictures are in English. */
export function pictureLocale(request: Request): Locale {
  const asked = new URL(request.url).searchParams.get("locale");
  const wanted = hasLocale(routing.locales, asked) ? asked : routing.defaultLocale;
  return wanted === "hi" ? "en" : wanted;
}

const dataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

export function Drawing({ drawing, width }: { drawing: PeopleDrawing; width: number }) {
  const [, , boxWidth, boxHeight] = drawing.viewBox.split(" ").map(Number);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- rendered by Satori
    <img
      alt=""
      width={width}
      height={Math.round((width * boxHeight) / boxWidth)}
      src={dataUri(peopleSvg(drawing))}
    />
  );
}

/** The widest row that still leaves room for every row. */
export function Crowd({
  count,
  problems = 0,
  width,
  height,
}: {
  count: number;
  problems?: number;
  width: number;
  height: number;
}) {
  const all = count + problems;
  for (let perRow = Math.min(8, Math.max(all, 3)); ; perRow++) {
    const drawing = drawPeople(all, { perRow, width, problems, maxRadius: 58 });
    if (drawing.height <= height || perRow >= 14)
      return <Drawing drawing={drawing} width={width} />;
  }
}

export function Qr({ value, size }: { value: string; size: number }) {
  const { data, size: cells } = encode(value, { ecc: "M", border: 2 });
  const d = data
    .flatMap((line, y) => line.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cells} ${cells}" shape-rendering="crispEdges">` +
    `<rect width="${cells}" height="${cells}" fill="#ffffff"/><path d="${d}" fill="#14204f"/></svg>`;
  // eslint-disable-next-line @next/next/no-img-element -- rendered by Satori
  return <img alt="" width={size} height={size} src={dataUri(svg)} />;
}

export function ProblemBadge({ children }: { children: string }) {
  return (
    <div
      style={{
        ...ROW,
        background: "#ffeae5",
        color: INK.problem,
        borderRadius: 24,
        padding: "12px 26px 12px 16px",
        fontSize: 38,
        fontWeight: 700,
      }}
    >
      <svg width="52" height="52" viewBox="0 0 24 24" style={{ marginRight: 18 }}>
        <rect width="24" height="24" rx="3" fill={INK.problem} />
        <path d="M10.4 4.5h3.2v9.5h-3.2zM10.4 16.5h3.2v3h-3.2z" fill="#ffffff" />
      </svg>
      {children}
    </div>
  );
}
