// Draw time of every atlas plate in Chromium (not a gate): the numbers behind each
// plate's `live` and `watchdog_ms` in catalog.yaml `plates:`.
//
//   node demo/tests/plate_times.mjs [BASE_URL] [slug,slug]   # default http://127.0.0.1:8772
//   node demo/tests/plate_times.mjs [BASE_URL] --starts      # only the cold and warm starts
//
// One fresh browser context: Run starts Python (cold start), then each plate is opened
// without drawing and drawn three times through window.Playground: "first" (fetches
// its data, loads scipy if it needs it), "checked" (a warm draw with the checker, what a
// Run or a "type" redraw costs) and "fast" (a warm draw without the checker, what a
// "pause" redraw or a scrub frame costs). Then a reload and Run again (warm start, from
// the HTTP cache). Writes demo/.cache/plate-times.json and prints a table.
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = (process.argv[2] || "http://127.0.0.1:8772") + "/matplotlib-demo/";
const STARTS = process.argv[3] === "--starts";
const ONLY = process.argv[3] && !STARTS ? new Set(process.argv[3].split(",")) : null;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

async function start() {
  await page.goto(BASE);
  await page.evaluate(() => {
    window.__stages = {};
    window.Playground.on("progress", (p) => { if (p.state === "done") window.__stages[p.key] = p.ms; });
  });
  const t0 = Date.now();
  await page.locator("#run").click();
  await page.waitForSelector("html[data-live='1']", { timeout: 240000 });
  const ms = Date.now() - t0;
  // Live is set after the first draw of the open entry: that draw's time, for the record.
  const draw = await page.evaluate(() => window.__demo.last && { entry: window.__demo.last.entry });
  return { ms, first_draw: draw, stages: await page.evaluate(() => window.__stages) };
}

const cold = await start();
console.log("cold start", cold);
const manifest = await page.evaluate(() => window.Playground.manifest());
const plates = STARTS ? [] : manifest.entries.filter((e) => e.kind === "plate" && (!ONLY || ONLY.has(e.id)));
const rows = [];
for (const e of plates) {
  await page.evaluate((id) => window.Playground.selectEntry(id, { autoRun: false }), e.id);
  const draw = (fast) => page.evaluate(async (f) => {
    const t0 = performance.now();
    const r = await window.Playground.run({ reason: "run", fast: f });
    return { wall: Math.round(performance.now() - t0), ok: !!r.ok, ms: r.result && r.result.ms, counts: r.result && r.result.counts,
      error: r.error && r.error.message };
  }, fast);
  const first = await draw(false);
  const checked = await draw(false);
  const fast = await draw(true);
  const row = { id: e.id, live: e.live, watchdog_ms: e.watchdog_ms, needs: e.needs, first, checked, fast,
    counts_equal_native: JSON.stringify(checked.counts) === JSON.stringify(e.variants.skill.counts) };
  rows.push(row);
  console.log(`${e.id.padEnd(20)} first ${String(first.wall).padStart(6)}  checked ${String(checked.wall).padStart(6)} (py ${checked.ms})  fast ${String(fast.wall).padStart(6)}  ${first.ok && checked.ok && fast.ok ? "" : "FAILED " + (first.error || checked.error || fast.error)}`);
}
const warm = await start();
console.log("warm start", warm);
writeFileSync(join(DEMO, ".cache", STARTS ? "start-times.json" : "plate-times.json"), JSON.stringify({ base: BASE, chromium: browser.version(), cold, warm, rows, errors }, null, 1));
if (errors.length) console.log("console errors:", errors);
await browser.close();
