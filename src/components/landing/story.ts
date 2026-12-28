import { INK, noFills, ORDER, outline, paint, type Point } from "@/lib/people";

/**
 * The opening of the landing page: one line that never lifts. Scrolling moves
 * the paper sideways and the pen draws on. Loaded only by browsers that show
 * the landing page.
 *
 * Distances are in "paper units", so the picture keeps its proportions on any
 * screen. The words are ordinary HTML that moves along with the paper.
 */
const STAGES = 6;
const TURN = Math.PI * 2;

const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

interface Person {
  /** Position along the line where this person is finished. */
  at: number;
  x: number;
  y: number;
  r: number;
  face: "smile" | "flat" | "unknown";
  fills: [path: Path2D, colour: string][];
}

interface Scene {
  /** Pixels per paper unit. */
  scale: number;
  /** Width of the screen in paper units; also one stage. */
  view: number;
  line: Point[];
  /** Where the pen rests at each stage. */
  rests: number[];
  people: Person[];
  tangle: {
    from: number;
    steps: number;
    x: number;
    y: number;
    r: number;
    left: number;
    right: number;
    ground: number;
  };
  sign: { at: number; x: number; y: number; size: number };
}

/** What the words take up, in pixels from the top left of the screen. */
interface Layout {
  width: number;
  height: number;
  /** Where each stage's words stop. */
  ends: number[];
  /** Where the small print of the last stage starts. */
  noteTop: number;
  button: { x: number; y: number; width: number; height: number };
}

function buildScene({ width, height, ends, noteTop, button }: Layout): Scene {
  const scale = Math.min(height, width * 1.65) / 800;
  const view = width / scale;
  const tall = height / scale;
  const narrow = view < 800;
  const stage = (i: number) => i * view;
  const ground = Math.min(
    narrow ? tall * 0.82 : Math.min(tall * 0.88, tall - 78 / scale),
    noteTop / scale - 16,
  );
  /** Largest person whose picture, `units` heads tall, clears the words. */
  const fit = (i: number, units: number, wanted: number) =>
    clamp((ground - ends[i] / scale - 14) / units, 18, wanted);

  const line: Point[] = [];
  const people: Person[] = [];
  const rests: number[] = [];
  const pen = () => line[line.length - 1];

  const to = (x: number, y: number) => {
    const [fromX, fromY] = pen();
    const steps = Math.max(1, Math.ceil(Math.hypot(x - fromX, y - fromY) / 7));
    for (let i = 1; i <= steps; i++) {
      line.push([mix(fromX, x, i / steps), mix(fromY, y, i / steps)]);
    }
  };
  const bend = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
    const [fromX, fromY] = pen();
    for (let i = 1; i <= 34; i++) {
      const t = i / 34;
      const u = 1 - t;
      const at = (p: number, a: number, b: number, q: number) =>
        u * u * u * p + 3 * u * u * t * a + 3 * u * t * t * b + t * t * t * q;
      line.push([at(fromX, ax, bx, x), at(fromY, ay, by, y)]);
    }
  };
  /** Along the ground, by hand rather than with a ruler. */
  const stroll = (x: number) => {
    const [fromX, fromY] = pen();
    const steps = Math.max(2, Math.ceil(Math.abs(x - fromX) / 9));
    for (let i = 1; i <= steps; i++) {
      line.push([
        mix(fromX, x, i / steps),
        mix(fromY, ground, i / steps) + Math.sin(i * 0.35) * 2.2,
      ]);
    }
  };
  const person = (
    x: number,
    y: number,
    r: number,
    look: number,
    colour: number,
    { facing = 1, face = "smile" }: { facing?: 1 | -1; face?: Person["face"] } = {},
  ) => {
    for (const [px, py] of outline(r, look, true)) to(x + px * facing, y + py);
    const spots = noFills();
    paint(spots, { x: 0, y: 0, r, look, colour, facing });
    // A stranger gets a body and nothing you could recognise.
    if (face === "unknown") spots[(colour + 1) % 3] = "";
    people.push({
      at: line.length - 6,
      x,
      y,
      r,
      face,
      fills: spots.flatMap((path, i) =>
        path ? [[new Path2D(path), INK.spots[i]]] : [],
      ) as Person["fills"],
    });
  };
  const rest = (back = 6) => rests.push(line.length - back);

  // 1. A tangle.
  line.push([-40, ground]);
  const left = view * (narrow ? 0.12 : 0.34);
  const right = view * (narrow ? 0.88 : 0.95);
  stroll(left);
  const space = ground + 40 - ends[0] / scale;
  const size = narrow ? clamp(space / 2.1, 60, 150) : 200;
  const tangle = {
    from: line.length,
    steps: 620,
    x: view * (narrow ? 0.5 : 0.66),
    y: narrow ? ground + 30 - Math.max(size, space / 2) : tall * 0.665,
    r: size,
    left,
    right,
    ground,
  };
  for (let i = 0; i <= tangle.steps; i++) line.push([0, 0]);
  line.push([right, ground]);
  stroll(stage(1) + view * 0.12);
  rest(0);

  // 2. A stranger with no face.
  {
    const r = narrow ? fit(1, 4.7, 86) : 118;
    const x = stage(1) + view * (narrow ? 0.5 : 0.64);
    stroll(x - r * 1.75);
    person(x, ground, r, 0, 2, { face: "unknown" });
    stroll(stage(2) + (narrow ? 14 : 40));
    rest(8);
  }

  // 3. Twenty-three people, back and forth.
  {
    const rows = narrow ? [6, 6, 6, 5] : [8, 8, 7];
    const pitch = narrow ? (view - 60) / 6 : Math.min(view * 0.112, 142);
    const base = ground - (narrow ? 34 : 46);
    const room = base - (ends[2] + 12) / scale;
    const r = Math.min(
      pitch / 3.62,
      narrow ? 24 : 28,
      Math.max(8, room / (4.4 + 4.75 * (rows.length - 1))),
    );
    const gap = Math.min(r * 5.4, (room - 4.4 * r) / (rows.length - 1));
    const top = base - (rows.length - 1) * gap;
    const start = stage(2) + (narrow ? 30 : (view - pitch * 8) / 2);
    const end = start + pitch * rows[0];
    let id = 0;
    bend(start, top, start - (narrow ? 24 : 70), ground, start - (narrow ? 34 : 90), top);
    rows.forEach((count, row) => {
      const y = top + row * gap;
      const facing = row % 2 ? -1 : 1;
      const inset = ((rows[0] - count) * pitch) / 2;
      for (let i = 0; i < count; i++) {
        const along = pitch * (i + 0.5) + inset;
        const x = facing > 0 ? start + along : end - along;
        to(x - facing * r * 1.75, y);
        person(x, y, r, ORDER[id], id % 3, { facing });
        id++;
      }
      const edge = facing > 0 ? end : start;
      const out = facing * (narrow ? 26 : 60);
      to(edge, y);
      if (row < rows.length - 1) bend(edge, y + gap, edge + out, y, edge + out, y + gap);
      else if (facing > 0) bend(edge + 60, ground, edge + 30, y, edge + 30, ground);
      else bend(edge, ground, edge + out, y, edge + out, ground);
    });
    stroll(stage(3) + view * 0.1);
    rest();
  }

  // 4. The same friend, round and round.
  {
    const r = fit(3, 4.75, narrow ? 66 : 84);
    const x = stage(3) + view * 0.5;
    to(x - r * 1.75, ground);
    person(x, ground, r, 5, 0);
    const y = ground - r * 2;
    bend(x + r * 2.9, y, x + r * 2.4, ground, x + r * 2.9, ground - r);
    for (let i = 0; i <= 260; i++) {
      const angle = (i / 260) * TURN * 3;
      const shrink = 1 - (i / 260) * 0.1;
      line.push([
        x + Math.cos(angle) * r * 2.9 * shrink + r * 0.1 * Math.sin(angle * 0.5),
        y - Math.sin(angle) * r * (2.42 + 0.1 * Math.sin(i * 0.05)) * shrink,
      ]);
    }
    bend(x + r * 3.4, ground, x + r * 2.4, ground - r * 0.8, x + r * 2.6, ground);
    stroll(stage(4) + view * 0.1);
    rest();
  }

  // 5. The problem sign.
  let sign: Scene["sign"];
  {
    const r = narrow ? fit(4, 5.4, 66) : 92;
    const x = stage(4) + view * (narrow ? 0.36 : 0.6);
    to(x - r * 1.75, ground);
    person(x, ground, r, 3, 1, { face: "flat" });
    const pole = x + r * 2.5;
    const half = r * 0.95;
    const foot = ground - r * 3.3;
    to(pole, ground);
    to(pole, foot);
    to(pole - half, foot);
    to(pole - half, foot - 2 * half);
    to(pole + half, foot - 2 * half);
    to(pole + half, foot);
    to(pole + 5, foot);
    sign = { at: line.length, x: pole, y: foot - 2 * half, size: 2 * half };
    to(pole + 6, ground);
    stroll(stage(5) + view * 0.04);
    rest();
  }

  // 6. Amina, with a face, and then round the button.
  {
    const r = narrow ? fit(5, 5.2, 74) : 104;
    const x = stage(5) + view * (narrow ? 0.5 : 0.26);
    to(x - r * 1.75, ground);
    person(x, ground, r, 2, 0);
    const pad = 11;
    const corner = 26;
    const x0 = stage(5) + button.x / scale - pad;
    const y0 = button.y / scale - pad;
    const x1 = x0 + button.width / scale + 2 * pad;
    const y1 = y0 + button.height / scale + 2 * pad;
    const middle = (y0 + y1) / 2;
    stroll(stage(5) + view * (narrow ? 0.93 : 0.97));
    bend(x1, middle, stage(6), ground - 60, x1 + (narrow ? 34 : 150), middle + 30);
    for (const off of [0, 3]) {
      to(x1 + off, y0 + corner);
      bend(x1 - corner, y0 - off, x1 + off, y0, x1, y0 - off);
      to(x0 + corner, y0 - off);
      bend(x0 - off, y0 + corner, x0, y0 - off, x0 - off, y0);
      to(x0 - off, y1 - corner);
      bend(x0 + corner, y1 + off, x0 - off, y1, x0, y1 + off);
      to(x1 - corner, y1 + off);
      bend(x1 + off, y1 - corner, x1, y1 + off, x1 + off, y1);
    }
    rest(0);
  }

  return { scale, view, line, rests, people, tangle, sign };
}

/** Starts the story and returns a function that stops it. */
export function runStory({
  root,
  canvas,
  captions,
}: {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  captions: HTMLElement[];
}): () => void {
  const context = canvas.getContext("2d");
  if (!context) return () => {};
  const g = context;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  let width = 1;
  let height = 1;
  let density = 1;
  let scene: Scene | null = null;
  let stopped = false;
  let visible = true;
  let frame = 0;
  let last = 0;
  let awakeUntil = 0;
  let clock = 0;
  /** Which stage we are at, and which one the scroll position asks for. */
  let at = 0;
  let goal = 0;
  const mouse = { x: 0, y: 0, goalX: 0, goalY: 0, moved: false, shake: 0 };

  function measure(): Layout {
    const box = canvas.getBoundingClientRect();
    const ends = captions.map((caption) => {
      const top = caption.getBoundingClientRect().top;
      return Math.max(
        ...[...caption.children]
          .filter((child) => !child.hasAttribute("data-note"))
          .map((child) => child.getBoundingClientRect().bottom - top),
      );
    });
    const final = captions[STAGES - 1];
    const from = final.getBoundingClientRect();
    const button = final.querySelector("a, button")!.getBoundingClientRect();
    const note = final.querySelector("[data-note]")!.getBoundingClientRect();
    return {
      width: box.width,
      height: box.height,
      ends,
      noteTop: note.top - from.top,
      button: {
        x: button.left - from.left,
        y: button.top - from.top,
        width: button.width,
        height: button.height,
      },
    };
  }

  function resize() {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    density = Math.min(devicePixelRatio || 1, width < 600 ? 2 : 1.5);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    scene = null;
    follow();
  }

  function follow() {
    const passed = clamp(-root.getBoundingClientRect().top / height, 0, STAGES - 1);
    // Without motion the story turns pages instead of sliding.
    goal = calm.matches ? Math.round(passed) : passed;
    wake();
  }

  function wake() {
    awakeUntil = performance.now() + (calm.matches ? 60 : 5000);
    if (frame || stopped || !visible) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    frame = 0;
    const passed = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (calm.matches) {
      at = goal;
    } else {
      clock += passed;
      at += (goal - at) * (1 - Math.exp(-passed * 7));
      const pull = 1 - Math.exp(-passed * 4);
      const before = mouse.x;
      mouse.x += (mouse.goalX - mouse.x) * pull;
      mouse.y += (mouse.goalY - mouse.y) * pull;
      mouse.shake = mouse.shake * 0.9 + Math.abs(mouse.x - before) * 60;
    }
    draw();
    if (!stopped && visible && (now < awakeUntil || Math.abs(goal - at) > 0.002)) {
      frame = requestAnimationFrame(tick);
    }
  }

  /** The tangle breathes, and pulls straight as the reader leaves it. */
  function moveTangle({ line, tangle }: Scene) {
    const loose = 1 - ease(0.15, 0.85, at);
    const drift = clock * 0.35;
    for (let i = 0; i <= tangle.steps; i++) {
      const t = i / tangle.steps;
      const a = t * TURN * 9;
      const knot = Math.pow(Math.sin(t * Math.PI), 0.45) * loose;
      const x =
        tangle.x +
        (Math.cos(a) * 0.62 + Math.cos(a * 2.37 + drift) * 0.42 + Math.sin(a * 0.51) * 0.22) *
          tangle.r *
          1.15;
      const y =
        tangle.y + (Math.sin(a) * 0.6 + Math.sin(a * 1.71 - drift) * 0.42) * tangle.r * 0.92;
      const point = line[tangle.from + i];
      point[0] = mix(mix(tangle.left, tangle.right, t), x, knot);
      point[1] = mix(tangle.ground, y, knot);
    }
  }

  function draw() {
    scene ??= buildScene(measure());
    const { scale, view, line, rests, people, sign } = scene;
    const from = clamp(Math.floor(at), 0, STAGES - 2);
    const part = clamp(at - from, 0, 1);
    const camera = view * (from + ease(0, 1, part));

    captions.forEach((caption, i) => {
      caption.style.transform = `translateX(${(i * view - camera) * scale}px)`;
    });

    let head = mix(rests[from], rests[from + 1], ease(0.12, 1, part));
    // On arrival the tangle draws itself.
    if (at < 0.02 && !calm.matches) head = rests[0] * clamp(clock / 2.6, 0.05, 1);
    head = Math.floor(head);
    moveTangle(scene);

    const seen = (x: number, margin: number) => x > camera - margin && x < camera + view + margin;
    const mouseX = camera + mouse.x * view;
    const mouseY = (mouse.y * height) / scale;
    /** The line shies away from the pointer. */
    const dodge = (point: Point): Point => {
      if (!mouse.moved || calm.matches) return point;
      const dx = point[0] - mouseX;
      const dy = point[1] - mouseY;
      const distance = Math.hypot(dx, dy);
      if (distance > 150 || distance < 0.01) return point;
      const tremble =
        1 + Math.sin(clock * 26 + distance * 0.06) * Math.min(0.5, mouse.shake * 0.04);
      const push = (Math.pow(1 - distance / 150, 2) * 30 * tremble) / distance;
      return [point[0] + dx * push, point[1] + dy * push];
    };

    const unit = density * scale;
    g.setTransform(unit, 0, 0, unit, -camera * unit, 0);
    g.clearRect(camera - 10, 0, view + 20, height / scale);

    for (const { at: done, x, y, fills } of people) {
      const shown = clamp((head - done + 30) / 50, 0, 1);
      if (!shown || !seen(x, 300)) continue;
      g.save();
      g.translate(x, y);
      g.scale(1, 1 - 0.7 * Math.pow(1 - shown, 3));
      g.globalAlpha = shown;
      for (const [path, colour] of fills) {
        g.fillStyle = colour;
        g.fill(path);
      }
      g.restore();
    }
    const raised = clamp((head - sign.at + 30) / 60, 0, 1);
    if (raised) {
      g.globalAlpha = raised;
      g.fillStyle = INK.problem;
      g.fillRect(sign.x - sign.size / 2, sign.y, sign.size, sign.size);
      g.globalAlpha = 1;
    }

    g.strokeStyle = INK.line;
    g.lineJoin = g.lineCap = "round";
    g.lineWidth = 6;
    g.beginPath();
    let down = false;
    let tip: Point | null = null;
    for (let i = 0; i < Math.min(head, line.length); i++) {
      if (!seen(line[i][0], 220)) {
        down = false;
        continue;
      }
      tip = dodge(line[i]);
      if (down) g.lineTo(...tip);
      else g.moveTo(...tip);
      down = true;
    }
    g.stroke();
    if (tip && head < line.length) {
      g.fillStyle = "#14204f";
      g.beginPath();
      g.arc(...tip, 11, 0, TURN);
      g.fill();
    }

    for (const { at: done, x, y, r, face } of people) {
      if (head < done || !seen(x, 300)) continue;
      const level = y - 2.32 * r;
      g.fillStyle = g.strokeStyle = INK.line;
      if (face === "unknown") {
        g.font = `800 ${r * 1.35}px "Playpen Sans", sans-serif`;
        g.textAlign = "center";
        g.fillText("?", x, level + r * 0.3);
        continue;
      }
      // Eyes follow the reader's pointer a little.
      const look = x + (mouse.moved ? clamp((mouseX - x) / 400, -1, 1) * r * 0.12 : 0);
      for (const side of [-0.34, 0.34]) {
        g.beginPath();
        g.arc(look + side * r, level, Math.max(2.4, r * 0.085), 0, TURN);
        g.fill();
      }
      g.lineWidth = Math.max(2.6, r * 0.075);
      g.beginPath();
      if (face === "flat") {
        g.moveTo(look - r * 0.25, level + r * 0.42);
        g.lineTo(look + r * 0.25, level + r * 0.42);
      } else {
        g.arc(look, level + r * 0.2, r * 0.3, 0.4, Math.PI - 0.4);
      }
      g.stroke();
    }
    if (head > sign.at) {
      const { x, y, size } = sign;
      g.fillStyle = "#fff";
      g.fillRect(x - size * 0.065, y + size * 0.18, size * 0.13, size * 0.38);
      g.fillRect(x - size * 0.065, y + size * 0.66, size * 0.13, size * 0.13);
    }
  }

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const box = canvas.getBoundingClientRect();
    mouse.goalX = clamp((event.clientX - box.left) / box.width, 0, 1);
    mouse.goalY = clamp((event.clientY - box.top) / box.height, 0, 1);
    mouse.moved = true;
    wake();
  };
  // Tabbing to the button has to bring its stage along.
  const onFocus = (event: FocusEvent) => {
    const stage = captions.findIndex((caption) => caption.contains(event.target as Node));
    if (stage < 0 || Math.abs(goal - stage) < 0.5) return;
    window.scrollTo(0, window.scrollY + root.getBoundingClientRect().top + stage * height);
  };

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const sight = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) wake();
  });
  sight.observe(root);
  window.addEventListener("scroll", follow, { passive: true });
  root.addEventListener("pointermove", onMove, { passive: true });
  root.addEventListener("focusin", onFocus);
  calm.addEventListener("change", follow);
  document.fonts?.ready.then(() => {
    scene = null;
    wake();
  });

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    sizes.disconnect();
    sight.disconnect();
    window.removeEventListener("scroll", follow);
    root.removeEventListener("pointermove", onMove);
    root.removeEventListener("focusin", onFocus);
    calm.removeEventListener("change", follow);
  };
}
