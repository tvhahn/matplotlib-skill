// G5: the real-browser gate for the live playground.
import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = join(DEMO, ".cache", "screens");
const manifest = JSON.parse(readFileSync(join(DEMO, "dist", "matplotlib-demo", "manifest.json"), "utf8"));
const hero = manifest.entries.find((e) => e.hero);
const LIVE_BUDGET_MS = 90000;
const PATH = "/matplotlib-demo/";
mkdirSync(SHOTS, { recursive: true });
const facts = {};
const record = (k, v) => { facts[k] = v; writeFileSync(join(DEMO, ".cache", "g5-facts.json"), JSON.stringify(facts, null, 1)); };

// Collect console errors, page errors, and CSP violations (page and worker).
function watch(page) {
  const errors = [];
  const csp = [];
  page.on("console", (m) => {
    const t = m.text();
    if (/Content Security Policy|Content-Security-Policy/i.test(t)) csp.push(t);
    else if (m.type() === "error") errors.push(t);
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("worker", (w) => w.on("console", (m) => {
    const t = m.text();
    if (/Content Security Policy/i.test(t)) csp.push(`worker: ${t}`);
    else if (m.type() === "error") errors.push(`worker: ${t}`);
  }));
  return { errors, csp };
}

const badgeText = (c) => `${c.ERROR === 0 && c.STYLE === 0 ? "✓ " : ""}${c.ERROR} error${c.ERROR === 1 ? "" : "s"} · ${c.STYLE} style${c.WARN ? ` · ${c.WARN} warn` : ""}`;

test.describe.configure({ mode: "serial" });

const doneRun = (page) => page.waitForFunction(() => /ran in|raised an error|restarted/.test(document.querySelector("#run-state").textContent));
async function runAndWait(page, trigger) {
  await page.evaluate(() => { document.querySelector("#run-state").textContent = ""; });
  await trigger();
  await doneRun(page);
}

test("desktop: instant first paint, live within budget, edit and run, presets, errors, CSP", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); // fresh = cold cache
  const page = await ctx.newPage();
  const w = watch(page);
  const t0 = Date.now();
  await page.goto(PATH);

  // Static first paint: the pre-rendered chart, the code and the checker result, before Python.
  await expect.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);
  record("first_paint_ms", Date.now() - t0);
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.skill.counts));
  await page.screenshot({ path: join(SHOTS, "desktop-static.png") });

  // Live: both scripts drawn by Pyodide, within the cold-cache budget, matching the native build.
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  const liveMs = Date.now() - t0;
  record("cold_live_ms", liveMs);
  expect(liveMs).toBeLessThanOrEqual(LIVE_BUDGET_MS);
  await expect(page.locator("#live-chip")).toBeVisible();
  expect(await page.$eval("#out-img", (i) => i.src.startsWith("blob:") && i.naturalWidth > 0)).toBe(true);
  const live = await page.evaluate(() => window.__demo);
  record("live_versions", { ...live.versions, pyodide: live.pyodide });
  expect(live.versions.python).toMatch(/^3\.14\./);
  expect(live.versions.matplotlib).toBe("3.10.8");
  for (const side of ["before", "skill"]) {
    expect(live.results[side].counts).toEqual(hero.variants[side].counts); // live == native
    expect(live.results[side].size_px).toEqual(hero.variants[side].size_px);
  }
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.skill.counts));
  await expect(page.locator("#timing")).toContainText("CPython 3.14");
  await expect(page.locator("#status")).toHaveText("Live ✓");
  record("timing_line", await page.locator("#timing").textContent());
  await page.screenshot({ path: join(SHOTS, "desktop-live.png") });

  // Edit and run: a new title reaches the figure (alt text is read back from the figure).
  const code = page.locator("#code");
  const original = await code.inputValue();
  await code.fill(original.replace("Loss Function Usage Across FEMTO Experiments", "A title typed in the browser"));
  await expect(page.locator("#dirty")).toBeVisible();
  await runAndWait(page, () => code.press("Control+Enter"));
  await expect(page.locator("#out-img")).toHaveAttribute("alt", /A title typed in the browser/);
  await expect(page.locator("#run-error")).toBeHidden();

  // A Python error: named with its line, the line marked, the last good chart kept and dimmed.
  const badLine = original.split("\n").findIndex((l) => l.includes('order = df["category"].tolist()')) + 1;
  await code.fill(original.replace('order = df["category"].tolist()', 'order = df["no_such_column"].tolist()'));
  await runAndWait(page, () => page.locator("#run").click());
  await expect(page.locator("#run-error")).toBeVisible();
  await expect(page.locator("#err-head")).toContainText(`KeyError: 'no_such_column' (line ${badLine} of skill.py)`);
  await expect(page.locator(".hl .ln.err")).toHaveCount(1);
  await expect(page.locator("#out")).toHaveClass(/stale/);
  await page.screenshot({ path: join(SHOTS, "desktop-error.png") });

  // Reset restores the shipped code; each preset gives the checker counts the native build recorded.
  await runAndWait(page, () => page.locator("#reset").click());
  await expect(code).toHaveValue(original);
  await expect(page.locator("#dirty")).toBeHidden();
  for (const pr of hero.presets) {
    await runAndWait(page, () => page.locator(`.preset[data-preset="${pr.id}"]`).click());
    await expect(page.locator("#check-count")).toHaveText(badgeText(pr.counts));
    await expect(page.locator(".hl .ln.changed")).toHaveCount(pr.edits.length);
    await runAndWait(page, () => page.locator("#reset").click());
  }
  record("presets", hero.presets.map((p) => `${p.id}: ${badgeText(p.counts)}`));

  // data.csv is editable too: Run redraws skill.py with the new numbers.
  await page.locator("#tab-data").click();
  const data = await code.inputValue();
  const first = data.split("\n")[1];
  await code.fill(data.replace(first, first.replace(/,[\d.]+$/, ",99.0")));
  await runAndWait(page, () => page.locator("#run").click());
  await expect(page.locator("#out-label")).toHaveText("skill.py");
  await expect(page.locator("#out-img")).toHaveAttribute("alt", /is \d+(\.\d)?x/);
  await runAndWait(page, () => page.locator("#reset").click());

  // plain.py tab shows the defaults version and its checker result.
  await page.locator("#tab-before").click();
  await expect(page.locator("#out-label")).toHaveText("plain.py");
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.before.counts));
  await page.locator("#tab-skill").click();

  // Every other pattern draws live and matches its native checker counts.
  for (const e of manifest.entries.filter((x) => !x.hero)) {
    await page.locator(`.pat[data-entry="${e.id}"]`).click();
    await page.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id && window.__demo.last.script === "before", e.id);
    await expect(page.locator("#check-count")).toHaveText(badgeText(e.variants.skill.counts));
    await page.screenshot({ path: join(SHOTS, `desktop-${e.id}.png`) });
  }

  // CSP binds the worker too: an off-list host is refused, the CDN is not.
  const off = await page.evaluate(() => window.__demo.probe("https://example.com/"));
  const cdn = await page.evaluate(() => window.__demo.probe("https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.js"));
  record("worker_csp_probe", { offlist_blocked: off.blocked, cdn_blocked: cdn.blocked });
  expect(off.blocked).toBe(true);
  expect(cdn.blocked).toBe(false);
  const otherViolations = w.csp.filter((t) => !t.includes("example.com"));
  record("csp_violations", { other: otherViolations });
  expect(otherViolations).toEqual([]);

  // R7: a fresh worker started from the HTTP cache.
  const restartMs = await page.evaluate(() => window.__demo.restartProbe());
  record("r7_worker_restart_ms", restartMs);

  const hosts = await page.evaluate(() => [...new Set(performance.getEntriesByType("resource").map((r) => new URL(r.name).origin))]);
  record("resource_origins_main_thread", hosts);
  const errs = w.errors.filter((t) => !t.includes("example.com"));
  record("console_errors", errs);
  expect(errs).toEqual([]);
  await ctx.close();
});

test("runaway code: the watchdog stops it, Python restarts, Run works again", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const w = watch(page);
  await page.goto(PATH);
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  await page.locator("#code").fill("while True:\n    pass\n");
  const t = Date.now();
  await runAndWait(page, () => page.locator("#run").click());
  await expect(page.locator("#err-head")).toContainText("ran for more than 20 s");
  await expect(page.locator("#run-state")).toContainText("Python restarted", { timeout: 120000 });
  record("watchdog_recovery_ms", Date.now() - t);
  await runAndWait(page, () => page.locator("#reset").click());
  await expect(page.locator("#run-state")).toContainText("ran in");
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.skill.counts));
  expect(w.errors).toEqual([]);
  await ctx.close();
});

test("phone: Start Python button, then live", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  const w = watch(page);
  await page.goto(PATH);
  await expect(page.locator("#start-btn")).toBeVisible();
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
  await page.screenshot({ path: join(SHOTS, "phone-static.png"), fullPage: true });
  await page.locator("#start-btn").tap();
  await expect(page.locator("#live-chip")).toBeVisible({ timeout: LIVE_BUDGET_MS });
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  await page.screenshot({ path: join(SHOTS, "phone-live.png"), fullPage: true });
  expect(w.errors).toEqual([]);
  expect(w.csp).toEqual([]);
  await ctx.close();
});

test("failure: CDN unreachable keeps the static page and says so", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route(/cdn\.jsdelivr\.net/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(PATH);
  await expect(page.locator("#failed")).toBeVisible({ timeout: 60000 });
  await expect(page.locator("#failed")).toContainText("pre-rendered");
  expect(await page.$eval("#out-img", (i) => i.naturalWidth > 0 && !i.src.startsWith("blob:"))).toBe(true);
  await page.screenshot({ path: join(SHOTS, "desktop-failed.png") });
  await ctx.close();
});

test("noscript: static charts and the message", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(PATH);
  // Playwright's JS-off mode stops script execution, but Chromium still parses <noscript>
  // as raw text in that mode, so the message is checked in the markup, not on screen.
  const html = await (await page.request.get(PATH)).text();
  expect(html).toMatch(/<noscript><p class="failed">JavaScript is off, so Python can't run here\./);
  await expect(page.locator("#live-chip")).toBeHidden();
  await expect(page.locator("#loader")).toBeHidden();
  for (const id of ["out-img", "vs-skill", "vs-before"]) {
    await expect.poll(() => page.$eval(`#${id}`, (i) => i.complete && i.naturalWidth > 0)).toBe(true);
  }
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
  await page.screenshot({ path: join(SHOTS, "desktop-noscript.png") });
  await ctx.close();
});

test("accessibility: axe-core, no serious or critical violations", async ({ browser }) => {
  // axe is evaluated over the DevTools protocol, which the page CSP does not govern,
  // so this runs on the real, CSP-enforced page after it has gone live.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(PATH);
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  const require = createRequire(import.meta.url);
  await page.evaluate(readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const res = await page.evaluate(async () => await window.axe.run(document, { resultTypes: ["violations"] }));
  const bad = res.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  record("axe", { violations: res.violations.map((v) => `${v.impact}: ${v.id} (${v.nodes.length})`) });
  expect(bad.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await ctx.close();
});
