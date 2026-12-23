// Review screenshots (not a gate): the page's states at 1440x900 and 390x844, both at
// deviceScaleFactor 2, written as <OUT_DIR>/final-<state>-<width>.png. Each state starts
// from a fresh context; the live ones press Run (Python starts only on a visitor's ask).
//
//   node demo/tests/screens.mjs OUT_DIR [BASE_URL] [state,state]
// BASE_URL defaults to http://127.0.0.1:8772 (a server of demo/dist, as on marlin).
//
// States: atlas (first view, static), live-<plate> (five plates drawn live; ship-tracks
// and relief-map after Run), preset (spotlight-stack's "Spotlight from 2015"), proof
// (the proof dialog), full (the full-size view, zoomed), everyday (a pattern with plain
// matplotlib beside it: the "Plain matplotlib" side shown), owndata (a CSV dropped and
// drawn). Console errors are printed per state.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.argv[2];
const BASE = (process.argv[3] || "http://127.0.0.1:8772") + "/matplotlib-demo/";
const ONLY = process.argv[4] ? new Set(process.argv[4].split(",")) : null;
if (!OUT) { console.error("usage: node screens.mjs OUT_DIR [BASE_URL] [state,...]"); process.exit(2); }
mkdirSync(OUT, { recursive: true });

const SIZES = {
  1440: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const LIVE_MS = 240000;
const CSV = readFileSync(join(DEMO, "..", "data", "raw", "public", "tips.csv"), "utf8");

const goLive = async (page) => {
  await page.locator("#run").click();
  await page.waitForSelector("html[data-live='1']", { timeout: LIVE_MS });
};
const settled = (page) => page.waitForFunction(() => {
  const s = document.getElementById("run-state").dataset.state;
  return !/^(running|loading)$/.test(s || "") && !document.getElementById("out").classList.contains("running");
}, null, { timeout: LIVE_MS });
const pictureIn = (page) => page.waitForFunction(() => {
  const i = document.getElementById("out-img");
  return i.complete && i.naturalWidth > 0;
}, null, { timeout: 60000 });
const lastIs = (page, id) => page.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id, id, { timeout: LIVE_MS });
async function openEntry(page, id) {
  await page.evaluate((id) => window.Playground.selectEntry(id), id);
  await page.waitForFunction((id) => window.Playground.entry().id === id, id);
}
async function livePlate(page, id, run) {
  await goLive(page);
  await settled(page);
  if (id !== (await page.evaluate(() => window.Playground.entry().id))) await openEntry(page, id);
  if (run) await page.locator("#run").click();
  await lastIs(page, id);
  await settled(page);
}
const top = (page) => page.evaluate(() => window.scrollTo(0, 0));
const toChart = (page) => page.evaluate(() => document.getElementById("out").scrollIntoView({ block: "start" }));

const STATES = {
  atlas: async () => {},
  "live-climate-poster": async (page) => { await livePlate(page, "climate-poster"); },
  "live-horizon": async (page) => { await livePlate(page, "horizon"); },
  "live-winter-sky": async (page) => { await livePlate(page, "winter-sky"); },
  "live-birth-wheel": async (page) => { await livePlate(page, "birth-wheel"); },
  "live-ship-tracks": async (page) => { await livePlate(page, "ship-tracks", true); },
  "live-relief-map": async (page) => { await livePlate(page, "relief-map", true); },
  preset: async (page) => {
    await livePlate(page, "spotlight-stack");
    const n = await page.evaluate(() => (window.__ev = window.__ev || [], window.Playground.on("result", (r) => window.__ev.push(r)), 0));
    await page.locator('#preset-list [data-preset="window-2015"]').click();
    await page.waitForFunction((n) => window.__ev.length > n, n, { timeout: 60000 });
    await settled(page);
  },
  proof: async (page) => {
    await livePlate(page, "climate-poster");
    await page.locator("#dl-proof").click();
    await page.locator(".proof-img").waitFor({ state: "visible", timeout: 120000 });
    await page.waitForTimeout(400);
  },
  full: async (page) => {
    await livePlate(page, "winter-sky");
    await page.locator(".full-open").click();
    await page.locator(".pg-full .full-img").evaluate((im) => im.decode());
    await page.locator(".full-scroll").click({ position: { x: 120, y: 160 } });
    await page.waitForTimeout(500);
  },
  everyday: async (page, w) => {
    await page.locator('.shelf input[value="everyday"]').check({ force: true });
    await goLive(page);
    await settled(page);
    await page.locator("#show-before").click();
    await page.waitForFunction(() => document.getElementById("show-before").getAttribute("aria-pressed") === "true");
    await settled(page);
    if (w === "390") await toChart(page);
  },
  owndata: async (page, w) => {
    await page.evaluate((csv) => {
      const dt = new DataTransfer();
      dt.items.add(new File([csv], "tips.csv", { type: "text/csv" }));
      const ev = (type) => new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt });
      document.body.dispatchEvent(ev("dragenter"));
      document.body.dispatchEvent(ev("dragover"));
      document.body.dispatchEvent(ev("drop"));
    }, CSV);
    await page.waitForSelector("html[data-owndata]", { timeout: 30000 });
    await page.waitForSelector("html[data-live='1']", { timeout: LIVE_MS });
    await settled(page);
    await pictureIn(page);
    if (w === "390") await top(page);
  },
};

const browser = await chromium.launch();
for (const [state, act] of Object.entries(STATES)) {
  if (ONLY && !ONLY.has(state)) continue;
  for (const [w, opts] of Object.entries(SIZES)) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(BASE);
    await pictureIn(page);
    const t0 = Date.now();
    try {
      await act(page, w);
      await pictureIn(page);
      if (/^live-|^preset$/.test(state) && w === "390") await top(page);
      await page.waitForTimeout(400); // the cross-fade
      await page.screenshot({ path: join(OUT, `final-${state}-${w}.png`) });
      console.log(state, w, `${Date.now() - t0} ms`, errors.length ? `errors: ${errors.join(" | ")}` : "");
    } catch (err) {
      console.log(state, w, "FAILED", String(err).split("\n")[0], errors.join(" | "));
    }
    await ctx.close();
  }
}
await browser.close();
console.log("screens written to", OUT);
