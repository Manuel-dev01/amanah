/** Dot positions for the trust ring, on a 200 x 200 canvas. */
export interface RingDot {
  x: number;
  y: number;
  r: number;
}

const RINGS = [
  { radius: 50, capacity: 14, dot: 6.5 },
  { radius: 68, capacity: 22, dot: 5.5 },
  { radius: 83, capacity: 32, dot: 4.5 },
  { radius: 95, capacity: 44, dot: 3.5 },
];

export const MAX_RING_DOTS = RINGS.reduce((sum, ring) => sum + ring.capacity, 0);

export function ringDots(count: number): { dots: RingDot[]; tracks: number[] } {
  const dots: RingDot[] = [];
  const tracks: number[] = [];
  let left = Math.min(Math.max(0, Math.floor(count)), MAX_RING_DOTS);
  for (const { radius, capacity, dot } of RINGS) {
    if (left <= 0 && tracks.length > 0) break;
    tracks.push(radius);
    const here = Math.min(left, capacity);
    for (let i = 0; i < here; i++) {
      // Slots are fixed by capacity, so existing dots stay put as people join.
      const angle = (i / capacity) * 2 * Math.PI - Math.PI / 2;
      dots.push({
        x: Math.round((100 + radius * Math.cos(angle)) * 100) / 100,
        y: Math.round((100 + radius * Math.sin(angle)) * 100) / 100,
        r: dot,
      });
    }
    left -= here;
  }
  return { dots, tracks };
}
