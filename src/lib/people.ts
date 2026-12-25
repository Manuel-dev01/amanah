/**
 * The drawing behind every trust record: one person for each different buyer
 * who spoke for a sale, drawn with a single line that never lifts. Pure functions that return
 * SVG path data, so the app, the share card and the landing page all match.
 *
 * Nobody here is a portrait. People take turns through a fixed order, so
 * neighbours always differ in shape as well as colour.
 */
export type Point = [number, number];
/** Three spot colours, plus paper for faces that sit on top of a colour. */
type Fills = [string, string, string, string];

export interface PeopleDrawing {
  viewBox: string;
  height: number;
  line: string;
  lineWidth: number;
  thinWidth: number;
  fills: Fills;
  eyes: string;
  mouths: string;
  signs: { poles: string; boxes: string; marks: string } | null;
  /** The newest buyer, kept apart so the line can draw them on. */
  added: { line: string; fills: Fills; eyes: string; mouths: string } | null;
}

/** Past this many people only the number keeps growing. */
export const MAX_DRAWN = 40;
const DRAWN_WHEN_MANY = 24;

/** Who comes next in line, as looks. */
export const ORDER = [2, 0, 4, 6, 3, 1, 5, 0, 4, 2, 8, 3, 6, 1, 8, 4, 0, 2, 5, 3, 6, 0, 1, 3];
const LOOKS = [0, 1, 2, 3, 4, 5, 6, 8];
const RAD = Math.PI / 180;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const round = (value: number) => String(Math.round(value * 10) / 10);
export const noFills = (): Fills => ["", "", "", ""];

/**
 * One head and shoulders as points, left to right, standing on y = 0. `fine` is
 * for drawings big enough to show the corners.
 */
export function outline(r: number, look: number, fine = false): Point[] {
  const points: Point[] = [];
  const centre = -2.5 * r;
  const near = r > 24;

  const curve = (...control: Point[]) => {
    const steps = fine ? 16 : near ? 12 : 7;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const weights = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      points.push([
        control.reduce((sum, p, k) => sum + p[0] * r * weights[k], 0),
        control.reduce((sum, p, k) => sum + p[1] * r * weights[k], 0),
      ]);
    }
  };
  const arc = (
    from: number,
    to: number,
    size: number | ((angle: number, t: number) => number) = 1,
    step = fine ? 5 : near ? 9 : 18,
  ) => {
    const steps = Math.ceil(Math.abs(to - from) / step);
    for (let i = 0; i <= steps; i++) {
      const angle = mix(from, to, i / steps);
      const q = typeof size === "function" ? size(angle, i / steps) : size;
      points.push([Math.cos(angle * RAD) * r * q, centre + Math.sin(angle * RAD) * r * q]);
    }
  };
  const bow = (t: number) => Math.sin(t * Math.PI);

  points.push([-1.75 * r, 0]);
  if (look === 6) {
    // Long hair, drawn before the face.
    curve([-1.75, 0], [-1.7, -1], [-1.4, -1.05], [-1.2, -1.1]);
    curve([-1.2, -1.1], [-1.25, -2], [-1.4, -3], [-0.95, -3.35]);
    arc(222, 318, 1.22);
    curve([0.95, -3.35], [1.4, -3], [1.25, -2], [1.2, -1.1]);
    curve([1.2, -1.1], [0.9, -1], [0.85, -1.6], [0.88, -2.2]);
    arc(10, 170);
    arc(200, 340, (_, t) => 1 - 0.28 * bow(t));
    arc(-15, 65);
    curve([0.42, -1.55], [0.5, -0.9], [1.7, -1.2], [1.75, 0]);
    return points;
  }
  if (look === 4) {
    // A headscarf wrapped round the face.
    curve([-1.75, 0], [-1.7, -1.1], [-1.3, -1.1], [-1.15, -1.9]);
    arc(165, 375, 1.24);
    curve([1.2, -2.2], [1.1, -1.2], [0.4, -1.1], [0, -1.3]);
    arc(90, 450, 0.86);
    curve([0, -1.64], [0.3, -1.2], [0.9, -1.2], [1.15, -1.35]);
    curve([1.15, -1.35], [1.5, -1.2], [1.72, -0.8], [1.75, 0]);
    return points;
  }

  curve([-1.75, 0], [-1.7, -1.2], [-0.5, -0.9], [-0.42, -1.55]);
  arc(116, 188);
  if (look === 0 || look === 5) {
    arc(205, 330, (_, t) => 1 - 0.3 * bow(t));
    arc(345, 195, 1.06);
    if (look === 5) {
      arc(195, 262, 1.1);
      const steps = fine ? 28 : 14;
      for (let i = 0; i <= steps; i++) {
        const angle = (110 + (i / steps) * 340) * RAD;
        points.push([Math.cos(angle) * r * 0.42, centre - r * 1.48 + Math.sin(angle) * r * 0.42]);
      }
      arc(278, 350, 1.1);
    } else {
      arc(195, 350, 1.12);
    }
  } else if (look === 1) {
    arc(150, 390, (angle) => 1.45 + 0.09 * Math.abs(Math.sin(angle * RAD * 5.5)), fine ? 4 : 7);
  } else if (look === 2) {
    arc(200, 335, (_, t) => 1 - 0.22 * bow(t));
    arc(345, 190, (_, t) => 1.05 + 0.55 * Math.pow(bow(t), 0.6));
    curve([-1.03, -2.7], [-1.5, -4.8], [0.1, -4.6], [0.1, -4]);
    curve([0.1, -4], [0.6, -5.1], [2, -4.1], [1.03, -2.7]);
  } else if (look === 3) {
    const cap: Point[] = [
      [-1.04, -0.35],
      [-0.92, -1.45],
      [0.92, -1.45],
      [1.04, -0.35],
      [-1.04, -0.35],
      [-1, -0.7],
      [1, -0.7],
      [1.04, -0.35],
    ];
    for (const [x, y] of cap) points.push([x * r, centre + y * r]);
  } else if (look === 8) {
    curve([-1, -2.7], [-1.3, -3], [-1.8, -2.7], [-1.75, -2.95]);
    curve([-1.75, -2.95], [-0.8, -3.3], [0.8, -3.3], [1.75, -2.95]);
    curve([1.75, -2.95], [1.8, -2.7], [1.3, -3], [0.98, -3.1]);
    arc(325, 215, 1.18);
    arc(215, 325, 1.23);
    curve([0.98, -3.1], [1.05, -2.9], [1.03, -2.7], [1, -2.6]);
  }
  arc(look === 1 ? 372 : 355, 424);
  curve([0.42, -1.55], [0.5, -0.9], [1.7, -1.2], [1.75, 0]);
  return points;
}

const joined = (points: Point[]) => points.map(([x, y]) => `L${round(x)} ${round(y)}`).join("");

const disc = (x: number, y: number, r: number) =>
  `M${round(x - r)} ${round(y)}a${round(r)} ${round(r)} 0 1 0 ${round(2 * r)} 0` +
  `a${round(r)} ${round(r)} 0 1 0 ${round(-2 * r)} 0`;

/** Adds spot colour, printed a little out of place like a cheap poster. */
export function paint(
  fills: Fills,
  {
    x,
    y,
    r,
    look,
    colour,
    facing,
  }: { x: number; y: number; r: number; look: number; colour: number; facing: 1 | -1 },
) {
  const slip = r * 0.13;
  const X = (v: number) => round(x + slip + v * r * facing);
  const Y = (v: number) => round(y + slip * 0.6 + v * r);
  fills[colour] +=
    `M${X(-1.75)} ${Y(0)}C${X(-1.7)} ${Y(-1.2)} ${X(-0.5)} ${Y(-0.9)} ${X(-0.42)} ${Y(-1.45)}` +
    `L${X(0.42)} ${Y(-1.45)}C${X(0.5)} ${Y(-0.9)} ${X(1.7)} ${Y(-1.2)} ${X(1.75)} ${Y(0)}Z`;

  const dome = (width: number, base: number) =>
    `M${X(-width)} ${Y(base)}A${round(width * r)} ${round(width * r)} 0 0 ` +
    `${facing > 0 ? 1 : 0} ${X(width)} ${Y(base)}Z`;
  const cy = y + slip * 0.6;
  const hair = () => {
    switch (look) {
      case 1:
        return dome(1.4, -2.75);
      case 2:
        return disc(x + slip + 0.1 * r * facing, cy - 3.6 * r, r * 0.98);
      case 3:
        return `M${X(-1)} ${Y(-3.95)}L${X(1)} ${Y(-3.95)}L${X(1)} ${Y(-2.9)}L${X(-1)} ${Y(-2.9)}Z`;
      case 4:
        return disc(x + slip, cy - 2.5 * r, r * 1.24);
      case 5:
        return disc(x + slip, cy - 3.98 * r, r * 0.45);
      case 8:
        return dome(1.12, -2.8);
      default:
        return dome(1, -2.85);
    }
  };
  fills[(colour + 1) % 3] += hair();
  if (look === 4) fills[3] += disc(x, y - 2.5 * r, r * 0.86);
}

function face(x: number, y: number, r: number, flat: boolean) {
  const eyeLine = y - 2.32 * r;
  const eye = Math.max(0.9, r * 0.085);
  return {
    eyes: disc(x - 0.34 * r, eyeLine, eye) + disc(x + 0.34 * r, eyeLine, eye),
    mouth: flat
      ? `M${round(x - 0.26 * r)} ${round(eyeLine + 0.45 * r)}h${round(0.52 * r)}`
      : `M${round(x - 0.28 * r)} ${round(eyeLine + 0.32 * r)}` +
        `q${round(0.28 * r)} ${round(0.32 * r)} ${round(0.56 * r)} 0`,
  };
}

/** How many people get drawn for a record of `count` buyers. */
export const drawnPeople = (count: number) => {
  const whole = Math.max(0, Math.floor(count));
  return whole > MAX_DRAWN ? DRAWN_WHEN_MANY : whole;
};

/**
 * Who holds a problem sign. Only the number is real: which buyer reported the
 * problem is private, so the places are fixed by the size of the crowd.
 */
export function signHolders(drawn: number, problems: number): Set<number> {
  const holders = new Set<number>();
  const wanted = Math.min(Math.max(0, problems), drawn);
  for (let at = Math.max(0, drawn - 3); holders.size < wanted; at = (at + 5 * drawn - 5) % drawn) {
    while (holders.has(at)) at = (at + 1) % drawn;
    holders.add(at);
  }
  return holders;
}

export function drawPeople(
  count: number,
  {
    perRow = 8,
    width = 328,
    problems = 0,
    fresh = false,
    maxRadius = 99,
  }: {
    perRow?: number;
    width?: number;
    problems?: number;
    /** Keep the newest person apart, to be drawn on. */
    fresh?: boolean;
    maxRadius?: number;
  } = {},
): PeopleDrawing {
  const n = drawnPeople(count);
  const holders = n > 0 ? signHolders(n, problems) : new Set<number>();
  const pad = Math.max(12, width * 0.045);
  const pitch = (width - 2 * pad) / perRow;
  const r = Math.min(pitch / 3.62, maxRadius);
  const rowGap = r * 5.45;
  const rows = Math.max(1, Math.ceil(n / perRow));
  const top = n > 0 ? r * (holders.size > 0 ? 4.75 : 4.6) : 12;
  const ground = (row: number) => top + row * rowGap;

  const fills = noFills();
  const signs = { poles: "", boxes: "", marks: "" };
  let added: PeopleDrawing["added"] = null;
  let line = "";
  let eyes = "";
  let mouths = "";

  for (let row = 0; row < rows; row++) {
    const y = ground(row);
    // The line snakes: every other row runs right to left.
    const facing = row % 2 ? -1 : 1;
    const start = facing > 0 ? pad : width - pad;
    line += `${row ? "L" : "M"}${round(row ? start : 2)} ${round(y)}`;

    for (let i = 0; i < Math.min(perRow, n - row * perRow); i++) {
      const id = row * perRow + i;
      const look = ORDER[id % ORDER.length];
      const x = start + facing * pitch * (i + 0.5);
      const isNew = fresh && id === n - 1;
      const path = joined(outline(r, look).map(([px, py]) => [x + px * facing, y + py]));
      const { eyes: eye, mouth } = face(x, y, r, holders.has(id));
      const own = isNew ? noFills() : fills;
      paint(own, { x, y, r, look, colour: id % 3, facing });
      if (isNew) {
        const from = `M${round(x - facing * pitch * 0.5)} ${round(y)}`;
        added = { line: from + path, fills: own, eyes: eye, mouths: mouth };
      } else {
        line += path;
        eyes += eye;
        mouths += mouth;
      }
      if (holders.has(id)) {
        const w = r * 1.7;
        const sx = x + r * 1.35;
        const sy = y - r * 4.5;
        const bar = (from: number, height: number) =>
          `M${round(sx - w * 0.08)} ${round(sy + w * from)}h${round(w * 0.16)}` +
          `v${round(w * height)}h${round(-w * 0.16)}Z`;
        signs.poles += `M${round(sx)} ${round(y)}V${round(sy + w)}`;
        signs.boxes += `M${round(sx - w / 2)} ${round(sy)}h${round(w)}v${round(w)}h${round(-w)}Z`;
        signs.marks += bar(0.15, 0.42) + bar(0.69, 0.16);
      }
    }

    if (row < rows - 1) {
      const end = facing > 0 ? width - pad : pad;
      const bend = (pad - 2) * 1.25 * facing;
      const next = ground(row + 1);
      line +=
        `L${round(end)} ${round(y)}C${round(end + bend)} ${round(y)} ` +
        `${round(end + bend)} ${round(next)} ${round(end)} ${round(next)}`;
    } else {
      const out = `L${round(facing > 0 ? width - 2 : 2)} ${round(y)}`;
      if (added) added.line += out;
      else line += out;
    }
  }

  const height = ground(rows - 1) + 6;
  return {
    viewBox: `0 0 ${round(width)} ${round(height)}`,
    height,
    line,
    lineWidth: Number(round(Math.max(1.9, Math.min(6, r * 0.24)))),
    thinWidth: Number(round(Math.max(1.1, r * 0.11))),
    fills,
    eyes,
    mouths,
    signs: holders.size > 0 ? signs : null,
    added,
  };
}

/** The little drawing beside a name. Always the same one for the same name. */
export function drawFace(name: string): PeopleDrawing {
  let hash = 7;
  for (const char of name.toLowerCase()) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  const look = LOOKS[hash % LOOKS.length];
  const colour = Math.floor(hash / LOOKS.length) % 3;
  const r = 18;
  const fills = noFills();
  paint(fills, { x: 0, y: 0, r, look, colour, facing: 1 });
  const { eyes, mouth } = face(0, 0, r, false);
  return {
    viewBox: "-42 -90 84 92",
    height: 92,
    line: `M-42 0${joined(outline(r, look))}L42 0`,
    lineWidth: 3.4,
    thinWidth: 2.2,
    fills,
    eyes,
    mouths: mouth,
    signs: null,
    added: null,
  };
}

export const INK = {
  line: "#1f3bb3",
  problem: "#b3240f",
  spots: ["#ff9b86", "#8fdcc0", "#b5cbff", "#ffffff"],
};

/** The same drawing as a standalone SVG file, for the share card. */
export function peopleSvg(d: PeopleDrawing): string {
  const stroke = (path: string, width: number) =>
    `<path d="${path}" fill="none" stroke="${INK.line}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const fill = (path: string, colour: string) =>
    path ? `<path d="${path}" fill="${colour}"/>` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${d.viewBox}">` +
    d.fills.map((path, i) => fill(path, INK.spots[i])).join("") +
    stroke(d.line, d.lineWidth) +
    fill(d.eyes, INK.line) +
    (d.mouths ? stroke(d.mouths, d.thinWidth) : "") +
    (d.signs
      ? stroke(d.signs.poles, d.lineWidth) +
        `<path d="${d.signs.boxes}" fill="${INK.problem}" stroke="#fff" stroke-width="1.5"/>` +
        fill(d.signs.marks, "#fff")
      : "") +
    `</svg>`
  );
}
