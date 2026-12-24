/**
 * Draws the logo: a buyer and a seller at a market counter, in one line that
 * never lifts, like every trading record. Uses no Pi logo and no Pi colours.
 * Also writes the icons the site shows in browsers and on home screens.
 *   npx tsx scripts/make-logo.ts ../docs/submission
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { INK, noFills, outline, paint } from "@/lib/people";

const SIZE = 1024;
const folder = process.argv[2] ?? ".";
const r = 134;
const ground = 818;
const people = [
  { x: 268, look: 2, colour: 0 },
  { x: 758, look: 4, colour: 1 },
];

const fills = noFills();
let line = `M-40 ${ground}`;
let faces = "";
for (const { x, look, colour } of people) {
  paint(fills, { x, y: ground, r, look, colour, facing: 1 });
  line += outline(r, look, true)
    .map(([px, py]) => `L${(x + px).toFixed(1)} ${(ground + py).toFixed(1)}`)
    .join("");
  const eyes = ground - 2.32 * r;
  for (const side of [-1, 1]) {
    faces += `<circle cx="${x + side * 0.36 * r}" cy="${eyes}" r="${r * 0.12}" fill="${INK.line}"/>`;
  }
  faces += `<path d="M${x - 0.34 * r} ${eyes + 0.32 * r}q${0.34 * r} ${0.4 * r} ${0.68 * r} 0" fill="none" stroke="${INK.line}" stroke-width="18" stroke-linecap="round"/>`;
}
line += `L${SIZE + 40} ${ground}`;

const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}">` +
  `<rect width="${SIZE}" height="${SIZE}" fill="#ffffff"/>` +
  fills.map((d, i) => d && `<path d="${d}" fill="${INK.spots[i]}"/>`).join("") +
  `<path d="${line}" fill="none" stroke="${INK.line}" stroke-width="32" stroke-linejoin="round" stroke-linecap="round"/>` +
  `<rect y="${ground}" width="${SIZE}" height="${SIZE - ground}" fill="${INK.line}"/>` +
  faces +
  `</svg>`;

async function main() {
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "logo.svg"), svg);
  const png = (size: number) => sharp(Buffer.from(svg)).resize(size).png().toBuffer();
  writeFileSync(path.join(folder, "logo-1024.png"), await png(SIZE));
  writeFileSync("src/app/icon.png", await png(192));
  writeFileSync("src/app/apple-icon.png", await png(180));
  writeFileSync("src/app/favicon.ico", ico(48, await png(48)));
}

/** An .ico file is a small header in front of a PNG. */
function ico(size: number, image: Buffer) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(size, 6);
  header.writeUInt8(size, 7);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(image.length, 14);
  header.writeUInt32LE(header.length, 18);
  return Buffer.concat([header, image]);
}
void main();
