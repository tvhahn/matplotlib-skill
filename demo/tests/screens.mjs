// Screenshots of the page for review: 1440x900 and 390x844, viewport and full page,
// static (the CDN stalled, so Python never arrives) and live.
//
//   node demo/tests/screens.mjs OUT_DIR [BASE_URL]
// BASE_URL defaults to http://127.0.0.1:8772 (a server of demo/dist, as on marlin).
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = process.argv[2];
const BASE = (process.argv[3] || "http://127.0.0.1:8772") + "/matplotlib-demo/";
if (!OUT) { console.error("usage: node screens.mjs OUT_DIR [BASE_URL]"); process.exit(2); }
mkdirSync(OUT, { recursive: true });

const SIZES = {
  1440: { viewport: { width: 1440, height: 900 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const browser = await chromium.launch();
for (const [w, opts] of Object.entries(SIZES)) {
  for (const mode of ["static", "live"]) {
    const ctx = await browser.newContext(opts);
    if (mode === "static") await ctx.route(/cdn\.jsdelivr\.net/, () => {}); // stall: never answers
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(BASE);
    await page.waitForFunction(() => document.getElementById("out-img").complete);
    if (mode === "live") {
      if (await page.locator("#start-btn").isVisible()) await page.locator("#start-btn").tap();
      await page.waitForSelector("html[data-live='1']", { timeout: 120000 });
      await page.waitForFunction(() => document.getElementById("run-state").dataset.state === "ready", null, { timeout: 120000 });
    } else {
      await page.waitForTimeout(1500);
    }
    await page.screenshot({ path: join(OUT, `${w}-${mode}-viewport.png`) });
    await page.screenshot({ path: join(OUT, `${w}-${mode}-full.png`), fullPage: true });
    if (errors.length) console.log(w, mode, "errors:", errors);
    await ctx.close();
  }
}
await browser.close();
console.log("screens written to", OUT);
