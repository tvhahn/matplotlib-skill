// Pre-publish screenshots (not a gate): the states the pre-publish sweep changed, at
// 1440x900 and 390x844 (deviceScaleFactor 2; the Everyday strip also at 360x640), written
// as <OUT_DIR>/pub-<state>-<width>.png. Each state starts from a fresh context.
//
//   node demo/tests/pub-screens.mjs OUT_DIR [BASE_URL] [state,state]
// BASE_URL defaults to http://127.0.0.1:8772 (a server of demo/dist, as on marlin).
//
// States: first (the first view), everyday (the Everyday shelf's first view), strip (a
// three-tab Everyday chart's code strip, edited, on a phone; also 360), notes (a plate
// that ships warnings: its grey "n notes" badge), cdn (cdn.jsdelivr.net blocked, Run
// pressed), slowload (the run line while Python loads over a slow CDN), link (a share
// link opened: the dimmed picture and its reason), header and footer (the blog's chrome;
// at the top of the page and at its foot). Console errors are printed per state.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { blogRoot } from "./blog-root.mjs";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.argv[2];
const BASE = (process.argv[3] || "http://127.0.0.1:8772") + "/matplotlib-demo/";
const ONLY = process.argv[4] ? new Set(process.argv[4].split(",")) : null;
if (!OUT) { console.error("usage: node pub-screens.mjs OUT_DIR [BASE_URL] [state,...]"); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const SHIP = join(resolve(DEMO, process.env.DEMO_OUT || "dist"), "matplotlib-demo");
const manifest = JSON.parse(readFileSync(join(SHIP, "manifest.json"), "utf8"));

const PHONE = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const SIZES = {
  1440: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  390: { viewport: { width: 390, height: 844 }, ...PHONE },
};
const EXTRA = { strip: { 360: { viewport: { width: 360, height: 640 }, ...PHONE } } };
const LIVE_MS = 240000;
const settled = (page) => page.waitForFunction(() => {
  const s = document.getElementById("run-state").dataset.state;
  return !/^(running|loading)$/.test(s || "") && !document.getElementById("out").classList.contains("running");
}, null, { timeout: LIVE_MS });
const pictureIn = (page) => page.waitForFunction(() => {
  const i = document.getElementById("out-img");
  return i.complete && i.naturalWidth > 0;
}, null, { timeout: 60000 });
const everyday = (page) => page.locator('.shelf label:has(input[value="everyday"])').click();
const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const linkHash = (st) => `#mpl=1.${b64url(deflateRawSync(Buffer.from(JSON.stringify(st))))}`;
const opening = manifest.entries.find((e) => e.featured);
const noted = manifest.entries.find((e) => e.kind === "plate" && e.variants.skill.counts.WARN > 1 && !e.variants.skill.counts.ERROR && !e.variants.skill.counts.STYLE);

const STATES = {
  first: async () => {},
  everyday: async (page) => { await everyday(page); await page.waitForFunction(() => window.Playground.entry().id === JSON.parse(document.getElementById("config").textContent).everyday); await pictureIn(page); },
  strip: async (page) => {
    await everyday(page);
    await page.waitForFunction(() => !document.getElementById("tab-before").hidden);
    await page.evaluate(() => window.Playground.setText("skill", `${window.Playground.text("skill")}\n# edited\n`, { source: "edit" }));
    await page.evaluate(() => document.querySelector(".pg-code").scrollIntoView({ block: "start", behavior: "instant" }));
    await page.evaluate(() => window.scrollBy({ top: -80, behavior: "instant" }));
  },
  notes: async (page) => {
    await page.evaluate((id) => window.Playground.selectEntry(id), noted.id);
    await page.waitForFunction((id) => window.Playground.entry().id === id, noted.id);
    await pictureIn(page);
    await page.locator("#check-count").scrollIntoViewIfNeeded();
    await page.locator("#check-count").focus();
  },
  cdn: async (page) => {
    await page.route(/cdn\.jsdelivr\.net/, (r) => r.abort());
    await page.locator("#run").click();
    await page.waitForFunction(() => document.getElementById("run-state").dataset.state === "failed", null, { timeout: 60000 });
    await page.evaluate(() => document.getElementById("out").scrollIntoView({ block: "start", behavior: "instant" }));
    await page.evaluate(() => window.scrollBy({ top: -80, behavior: "instant" }));
  },
  slowload: async (page) => {
    await page.route(/cdn\.jsdelivr\.net/, async (r) => { await new Promise((res) => setTimeout(res, 1500)); r.continue(); });
    await page.locator("#run").click();
    await page.waitForFunction(() => / of \d+ MB/.test(document.getElementById("run-state").textContent), null, { timeout: 120000 });
    await page.evaluate(() => document.querySelector(".code-foot").scrollIntoView({ block: "center", behavior: "instant" }));
  },
  link: async (page) => {
    const code = readFileSync(join(SHIP, opening.variants.skill.script), "utf8");
    await page.goto(BASE + linkHash({ v: 1, e: opening.id, s: `${code}\n# from a link\n` }));
    await page.waitForFunction(() => document.getElementById("run-state").dataset.state === "held");
    await pictureIn(page);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  },
  header: async () => {},
  footer: async (page) => { await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" })); },
};

const browser = await chromium.launch();
for (const [state, act] of Object.entries(STATES)) {
  if (ONLY && !ONLY.has(state)) continue;
  for (const [w, opts] of Object.entries({ ...SIZES, ...(EXTRA[state] || {}) })) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error" && !blogRoot(m) && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await page.goto(BASE);
    await pictureIn(page);
    const t0 = Date.now();
    try {
      await act(page, w);
      await page.waitForTimeout(500);
      const clip = state === "header" ? { x: 0, y: 0, width: opts.viewport.width, height: 120 } : undefined;
      await page.screenshot({ path: join(OUT, `pub-${state}-${w}.png`), clip });
      const line = await page.evaluate(() => `${document.getElementById("run-state").dataset.state}: ${document.getElementById("run-state").textContent}`);
      console.log(state, w, `${Date.now() - t0} ms`, `[${line}]`, errors.length ? `errors: ${errors.join(" | ")}` : "");
    } catch (err) {
      console.log(state, w, "FAILED", String(err).split("\n")[0], errors.join(" | "));
    }
    await ctx.close();
  }
}
await browser.close();
console.log("screens written to", OUT);
