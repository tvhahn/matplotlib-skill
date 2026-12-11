// G5: the real-browser gate for Step 1 (the hero).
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

test("desktop: instant first paint, live swap within budget, wipe, badges, CSP", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); // fresh = cold cache
  const page = await ctx.newPage();
  const w = watch(page);
  const t0 = Date.now();
  await page.goto(PATH);

  // Static first paint: both pre-renders decoded before Python is involved.
  for (const side of ["before", "skill"]) {
    await expect.poll(() => page.$eval(`#img-${side}`, (i) => i.complete && i.naturalWidth > 0)).toBe(true);
  }
  record("first_paint_ms", Date.now() - t0);
  await page.screenshot({ path: join(SHOTS, "desktop-static.png") });
  await expect(page.locator("#badge-before .count")).toHaveText(badgeText(hero.variants.before.counts));
  await expect(page.locator("#badge-skill .count")).toHaveText(badgeText(hero.variants.skill.counts));

  // Live: both images swapped to blob: PNGs, chip shown, within the cold-cache budget.
  await expect(page.locator("#live-chip")).toBeVisible({ timeout: LIVE_BUDGET_MS });
  const liveMs = Date.now() - t0;
  record("cold_live_ms", liveMs);
  expect(liveMs).toBeLessThanOrEqual(LIVE_BUDGET_MS);
  for (const side of ["before", "skill"]) {
    expect(await page.$eval(`#img-${side}`, (i) => i.src.startsWith("blob:") && i.naturalWidth > 0)).toBe(true);
  }
  const live = await page.evaluate(() => window.__demo);
  record("live_versions", { ...live.versions, pyodide: live.pyodide });
  expect(live.versions.python).toMatch(/^3\.14\./);
  expect(live.versions.matplotlib).toBe("3.10.8");
  for (const side of ["before", "skill"]) {
    expect(live.results[side].counts).toEqual(hero.variants[side].counts); // live == native
    expect(live.results[side].size_px).toEqual(hero.variants[side].size_px);
  }
  await expect(page.locator("#badge-before .count")).toHaveText(badgeText(hero.variants.before.counts));
  await expect(page.locator("#badge-skill .count")).toHaveText(badgeText(hero.variants.skill.counts));
  await expect(page.locator("#timing")).toContainText("CPython 3.14");
  await expect(page.locator("#status")).toHaveText("Live ✓");
  record("timing_line", await page.locator("#timing").textContent());

  // Badge opens to list the issues.
  await page.locator("#badge-before summary").click();
  await expect(page.locator("#badge-before .issues li")).toHaveCount(hero.variants.before.issues.length || 1);

  // Wipe: keyboard and pointer both move the divider.
  const pos = () => page.$eval("#wipe", (el) => el.style.getPropertyValue("--pos"));
  expect(await pos()).toBe("50%");
  await page.locator("#wipe-range").focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowLeft");
  expect(await pos()).toBe("40%");
  const box = await page.locator(".canvas").boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5, { steps: 8 });
  await page.mouse.up();
  const p = parseFloat(await pos());
  expect(p).toBeGreaterThan(75);
  expect(p).toBeLessThan(85);
  await page.locator("#wipe-range").fill("50");
  await page.screenshot({ path: join(SHOTS, "desktop-live.png") });

  // CSP binds the worker too: an off-list host is refused, the CDN is not.
  const off = await page.evaluate(() => window.__demo.probe("https://example.com/"));
  const cdn = await page.evaluate(() => window.__demo.probe("https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.js"));
  record("worker_csp_probe", { offlist_blocked: off.blocked, cdn_blocked: cdn.blocked });
  expect(off.blocked).toBe(true);
  expect(cdn.blocked).toBe(false);
  const expectedViolations = w.csp.filter((t) => t.includes("example.com"));
  const otherViolations = w.csp.filter((t) => !t.includes("example.com"));
  record("csp_violations", { expected_from_probe: expectedViolations.length, other: otherViolations });
  expect(otherViolations).toEqual([]);

  // R7: a fresh worker started from the HTTP cache.
  const restartMs = await page.evaluate(() => window.__demo.restartProbe());
  record("r7_worker_restart_ms", restartMs);

  // Only requests: same origin + the pinned CDN.
  const hosts = await page.evaluate(() => [...new Set(performance.getEntriesByType("resource").map((r) => new URL(r.name).origin))]);
  record("resource_origins_main_thread", hosts);
  const errs = w.errors.filter((t) => !t.includes("example.com"));
  record("console_errors", errs);
  expect(errs).toEqual([]);
  await ctx.close();
});

test("phone: toggle instead of divider, Run live button, then live", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  const w = watch(page);
  await page.goto(PATH);
  await expect(page.locator(".toggle")).toBeVisible();
  await expect(page.locator("#wipe-range")).toBeHidden();
  await expect(page.locator("#start-btn")).toBeVisible();
  const pos = () => page.$eval("#wipe", (el) => el.style.getPropertyValue("--pos"));
  expect(await pos()).toBe("0%"); // skill side shown by default
  await page.locator('.toggle [data-show="before"]').tap();
  expect(await pos()).toBe("100%");
  await expect(page.locator('.toggle [data-show="before"]')).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: join(SHOTS, "phone-static-before.png"), fullPage: true });
  await page.locator('.toggle [data-show="skill"]').tap();
  await page.locator("#start-btn").tap();
  await expect(page.locator("#live-chip")).toBeVisible({ timeout: LIVE_BUDGET_MS });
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
  expect(await page.$eval("#img-skill", (i) => i.naturalWidth > 0 && !i.src.startsWith("blob:"))).toBe(true);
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
  for (const side of ["before", "skill"]) {
    await expect.poll(() => page.$eval(`#img-${side}`, (i) => i.complete && i.naturalWidth > 0)).toBe(true);
  }
  await page.screenshot({ path: join(SHOTS, "desktop-noscript.png") });
  await ctx.close();
});

test("accessibility: axe-core, no serious or critical violations", async ({ browser }) => {
  // axe is evaluated over the DevTools protocol, which the page CSP does not govern,
  // so this runs on the real, CSP-enforced page after it has gone live.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(PATH);
  await expect(page.locator("#live-chip")).toBeVisible({ timeout: LIVE_BUDGET_MS });
  const require = createRequire(import.meta.url);
  await page.evaluate(readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const res = await page.evaluate(async () => await window.axe.run(document, { resultTypes: ["violations"] }));
  const bad = res.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  record("axe", { violations: res.violations.map((v) => `${v.impact}: ${v.id} (${v.nodes.length})`) });
  expect(bad.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await ctx.close();
});
