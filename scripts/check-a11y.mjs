/**
 * Opens every screen on the local server as a phone would and reports what gets
 * in the way of people: axe's rules, text at twice the size, small buttons.
 *   npm run dev -- -p 3111     (in another window, with the demo data)
 *   npm run check:a11y [-- vi [pay]]     (only the screens with "pay" in the name)
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const BASE = process.env.AMANAH_URL ?? "http://localhost:3111";
const BROWSER =
  process.env.BROWSER_PATH ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const locale = process.argv[2] ?? "en";
const only = process.argv[3] ?? "";
const prefix = `/${locale}`;
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const shieldWith = (words) => `const area = document.querySelector("textarea");
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set
    .call(area, ${JSON.stringify(words)});
  area.dispatchEvent(new Event("input", { bubbles: true }));
  await wait(300);
  document.querySelector("form button[type=submit]").click();
  await wait(2500);`;

/** [name, address, who, something to do first] */
const SCREENS = [
  ["landing", "/", null],
  ["first steps", "/start", null],
  ["safety", "/safety", null],
  ["examples", "/examples", null],
  [
    "example, try",
    "/examples/try",
    null,
    `const press = async () => { document.querySelector("article section:nth-of-type(2) button").click(); await wait(300); };
     await press(); await press(); await press(); await press();
     document.querySelectorAll("article section button")[0].click(); await wait(300);`,
  ],
  [
    "example, honest",
    "/examples/honest",
    null,
    `document.querySelector("article section button + button").click(); await wait(400);`,
  ],
  [
    "example, circle",
    "/examples/circle",
    null,
    `[...document.querySelectorAll("article button")].slice(0, 2).forEach((b) => b.click());
     await wait(400);`,
  ],
  ["example, problem", "/examples/problem", null],
  ["record", "/u/amina_stores", null],
  [
    "record, reporting a thing",
    "/u/amina_stores",
    null,
    `document.querySelector("button[aria-expanded]").click(); await wait(300);`,
  ],
  ["record, private", "/u/no_wallet", null],
  ["pay from page", "/u/amina_stores/pay", null],
  ["item page", "@item", null],
  ["join", "/join/amina_stores", null],
  ["unknown person", "/u/nobody_here", null],
  ["unknown page", "/nothing/here", null],
  ["developers", "/developers", null],
  ["evidence", "/evidence", null],
  ["privacy", "/privacy", null],
  ["terms", "/terms", null],
  ["signed out", "/receive", null],
  ["home", "/", "amina_stores"],
  ["home, new", "/", "new_pioneer"],
  ["home, did it arrive", "@arrived", "demo_buyer_12"],
  ["just paid", "@paid", "demo_buyer_11"],
  ["receive", "/receive", "amina_stores"],
  ["scan", "/scan", "tunde_buys"],
  ["shield", "/shield", "tunde_buys"],
  [
    "shield, scam",
    "/shield",
    "tunde_buys",
    shieldWith("Reply with your wallet passphrase to get 20 Pi"),
  ],
  ["shield, someone's record", "/shield", "tunde_buys", shieldWith("@amina_stores")],
  ["shield, unknown person", "/shield", "tunde_buys", shieldWith("nobody_here")],
  [
    "shield, may the AI read it",
    "/shield",
    "tunde_buys",
    shieldWith("Call me on 0803 123 4567 about the phone") +
      `document.querySelector("details").open = true;`,
  ],
  ["things", "/shop", "amina_stores"],
  ["pro", "/pro", "amina_stores"],
  ["invite", "/invite", "amina_stores"],
  ["wallet", "/wallet", "no_wallet"],
  ["wallet, typed", "/wallet", "kofi_typed"],
  ["share", "/share", "amina_stores"],
  ["share, private", "/share", "no_wallet"],
  ["settings", "/settings", "amina_stores"],
  ["trade", "@trade", "amina_stores"],
  ["pay", "@pay", "tunde_buys"],
  ["pay, typed address", "@pay-typed", "tunde_buys"],
  [
    "pay, filled in",
    "@pay",
    "tunde_buys",
    `document.querySelector("main a[target=_blank]").click();`,
  ],
  ["pay by hand", "@pay", "tunde_buys", `document.querySelector("main button.underline").click();`],
].filter(([name]) => name.includes(only));

const profile = mkdtempSync(path.join(tmpdir(), "a11y-"));
const port = 9300 + Math.floor(Math.random() * 500);
const browser = spawn(
  BROWSER,
  [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "about:blank",
  ],
  { stdio: "ignore" },
);

async function browserAddress() {
  for (let i = 0; i < 60; i++) {
    try {
      const info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      return info.webSocketDebuggerUrl;
    } catch {
      await sleep(200); // Still starting.
    }
  }
  throw new Error(`No browser at ${BROWSER}. Set BROWSER_PATH.`);
}

/** Sends commands to the browser, or to one of its tabs. */
async function connect(address) {
  const socket = new WebSocket(address);
  await new Promise((resolve) => (socket.onopen = resolve));
  const waiting = new Map();
  let lastId = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    waiting.get(message.id)?.(message.result);
    waiting.delete(message.id);
  };
  return (method, params = {}) =>
    new Promise((resolve) => {
      waiting.set(++lastId, resolve);
      socket.send(JSON.stringify({ id: lastId, method, params }));
    });
}

/** A phone of its own: nothing it stores is seen by the others. */
async function newPhone(browserSend) {
  const { browserContextId } = await browserSend("Target.createBrowserContext");
  const { targetId } = await browserSend("Target.createTarget", {
    url: "about:blank",
    browserContextId,
  });
  const send = await connect(`ws://127.0.0.1:${port}/devtools/page/${targetId}`);
  async function run(code) {
    const answer = await send("Runtime.evaluate", {
      expression: `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (!answer) throw new Error("The page moved on while it was being checked");
    if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description);
    return answer.result?.value;
  }
  async function open(address) {
    await send("Page.navigate", { url: BASE + address });
    for (let i = 0; i < 100; i++) {
      await sleep(150);
      if (await run(`return document.readyState === "complete"`)) break;
    }
    // Until nothing says it is loading any more. A few screens always have a status.
    for (let i = 0; i < 24; i++) {
      await sleep(250);
      if (!(await run(`return !!document.querySelector("main [role=status]")`))) break;
    }
    await sleep(500);
  }
  await send("Page.enable");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 360,
    height: 740,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await open("/privacy");
  return { run, open };
}

/** Something to pay for, asked by the demo seller. */
async function payRequest(seller = "amina_stores") {
  const response = await fetch(`${BASE}/api/intents`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-amanah-dev-persona": seller },
    body: JSON.stringify({ amount: "1", item: "Phone case" }),
  });
  return (await response.json()).id;
}

const RULES = `
  // Unpins the bar at the bottom, or it counts as covering what scrolls under it.
  const unpin = document.createElement("style");
  unpin.textContent = ".sticky, .fixed { position: static !important }";
  document.head.append(unpin);
  const { violations } = await axe.run(
    { exclude: ["nextjs-portal", "[data-dev-bar]"] },
    { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] },
  );
  unpin.remove();
  return violations.flatMap(({ id, help, nodes }) =>
    nodes.slice(0, 4).map((node) =>
      id + ": " + help + "\\n      " + node.html.slice(0, 160) +
      (id === "color-contrast" ? "\\n      " + node.any[0]?.message : "")));`;

const SMALL = `
  return [...document.querySelectorAll("a, button, input, textarea, select, [role=button]")]
    .filter((e) => e.checkVisibility() && !e.closest("nextjs-portal, [data-dev-bar], p, li p, .sr-only"))
    .filter((e) => !(e.type === "file" || e.classList.contains("sr-only")))
    .map((e) => [e, (e.closest("label") ?? e).getBoundingClientRect()])
    .filter(([, box]) => box.width > 0 && (box.height < 44 || box.width < 44))
    .map(([e, box]) => "small, " + Math.round(box.width) + " x " + Math.round(box.height) + ": " +
      (e.innerText || e.getAttribute("aria-label") || e.outerHTML).slice(0, 80));`;

const WIDE = `
  // Not innerWidth: a phone zooms out when something is too wide, and that grows too.
  const width = document.documentElement.clientWidth;
  const wide = document.documentElement.scrollWidth - width;
  if (wide <= 0) return [];
  const widest = [...document.querySelectorAll("body *")]
    .filter((e) => e.getBoundingClientRect().right > width + 1 && !e.closest("nextjs-portal"))
    .slice(-2).map((e) => e.outerHTML.slice(0, 140));
  return ["text at 200% is " + wide + " px too wide\\n      " + widest.join("\\n      ")];`;

async function check({ run, open }, [name, address, who, before]) {
  const key = JSON.stringify("amanah.dev-persona");
  await run(who ? `localStorage.setItem(${key}, "${who}")` : `localStorage.clear()`);
  if (address === "@item") {
    const headers = { "x-amanah-dev-persona": "amina_stores" };
    const { items } = await (await fetch(`${BASE}/api/listings`, { headers })).json();
    await open(`${prefix}/l/${items[0].id}`);
  } else if (address === "@trade") {
    await open(`${prefix}/`);
    const link = await run(
      `return document.querySelector('main a[href*="/trades/"]')?.getAttribute("href")`,
    );
    if (!link) throw new Error("No trade to open. Run npm run db:seed.");
    await open(link);
  } else if (address === "@pay") {
    await open(`${prefix}/i/${await payRequest()}`);
  } else if (address === "@pay-typed") {
    await open(`${prefix}/i/${await payRequest("kofi_typed")}`);
  } else if (address === "@arrived" || address === "@paid") {
    // Something they paid for and haven't answered about.
    const id = await payRequest();
    await fetch(`${BASE}/api/dev/pay`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-amanah-dev-persona": who },
      body: JSON.stringify({ id }),
    });
    await open(address === "@paid" ? `${prefix}/i/${id}` : `${prefix}/`);
  } else {
    await open(prefix + address);
  }
  if (before) await run(before);
  await run(axe + ";window.axe = axe;");
  const found = [...(await run(RULES)), ...(await run(SMALL))];
  await run(`document.documentElement.style.fontSize = "200%"; await wait(300);`);
  found.push(...(await run(WIDE)));
  console.log(`${found.length ? "LOOK" : "ok  "}  ${name}`);
  for (const line of new Set(found)) console.log(`    ${line}`);
  return found.length;
}

let problems = 0;
const browserSend = await connect(await browserAddress());
try {
  const left = [...SCREENS];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      const phone = await newPhone(browserSend);
      for (let screen; (screen = left.shift());) {
        const found = await check(phone, screen);
        problems += found; // Not in one step: the others add to it during the wait.
      }
    }),
  );
  console.log(problems ? `${problems} things to look at.` : "All good.");
} finally {
  await Promise.race([browserSend("Browser.close"), sleep(1000)]);
  browser.kill();
  await sleep(500);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  } catch {
    // Windows lets go of the browser's files late. They are only in the temp folder.
  }
}
process.exit(problems ? 1 : 0);
