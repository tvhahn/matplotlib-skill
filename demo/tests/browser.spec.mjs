// G5: the real-browser gate for the live playground.
import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.DEMO_OUT || join(DEMO, "dist");
const SHOTS = join(DEMO, ".cache", "screens");
const manifest = JSON.parse(readFileSync(join(OUT, "matplotlib-demo", "manifest.json"), "utf8"));
const hero = manifest.entries.find((e) => e.featured) || manifest.entries.find((e) => e.hero);
const PLAYABLE = manifest.entries.filter((e) => e.playground !== false);
const groupOf = (e) => e.group || e.pattern_file.replace(/\.md$/, "");
const LIVE_BUDGET_MS = 90000;
const PATH = "/matplotlib-demo/";
mkdirSync(join(DEMO, ".cache"), { recursive: true });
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

// Python is deferred until the playground nears the viewport (or a [data-run] click).
const toPlayground = (page) => page.locator("#playground").scrollIntoViewIfNeeded();
const pyRequests = (reqs) => reqs.filter((u) => /cdn\.jsdelivr\.net|\/worker\.js$/.test(u));

const nearSize = (a, b) => { for (const k of [0, 1]) expect(Math.abs(a[k] - b[k])).toBeLessThanOrEqual(2); };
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
  const reqs = [];
  page.on("request", (r) => reqs.push(r.url()));
  const t0 = Date.now();
  await page.goto(PATH);

  // Python is not requested while the playground is more than a viewport away.
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => document.getElementById("playground").getBoundingClientRect().top > 2 * innerHeight)).toBe(true);
  expect(pyRequests(reqs)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBeUndefined();
  expect(reqs.filter((u) => u.endsWith("/manifest.json"))).toEqual([]); // first-view budget
  await toPlayground(page);

  // Static first paint: the pre-rendered chart, the code and the checker result, before Python.
  await expect.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);
  record("first_paint_ms", Date.now() - t0);
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.skill.counts));
  await page.screenshot({ path: join(SHOTS, "desktop-static.png") });

  // Live: both scripts drawn by Pyodide, within the cold-cache budget, matching the native build.
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBe("near");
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

  // Every other playground entry draws live (.npz ones included) and matches its native
  // checker counts and size; picked with the pattern chips and the dataset select.
  for (const e of PLAYABLE.filter((x) => x.id !== hero.id)) {
    const last = e.variants.before ? "before" : "skill";
    await page.locator(`#pg-pattern [data-group="${groupOf(e)}"]`).click();
    if ((await page.inputValue("#pg-entry")) !== e.id) await page.selectOption("#pg-entry", e.id);
    await page.waitForFunction(([id, s]) => window.__demo.last && window.__demo.last.entry === id && window.__demo.last.script === s, [e.id, last], { timeout: 60000 });
    await expect(page.locator("#check-count")).toHaveText(badgeText(e.variants.skill.counts));
    await expect(page.locator("#tab-before")).toBeVisible({ visible: !!e.variants.before });
    // Size: within 2 px of the native render (text metrics differ slightly in WebAssembly;
    // exact parity is G3's job, under its own raster rule).
    if (last === "skill") nearSize(await page.evaluate(() => window.__demo.last.size_px), e.variants.skill.size_px);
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

test("[data-run]: a click far from the playground scrolls, starts Python, opens the entry and preset", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const w = watch(page);
  const reqs = [];
  page.on("request", (r) => reqs.push(r.url()));
  await page.goto(PATH);
  const npz = PLAYABLE.find((e) => e.data_kind === "npz" && e.data_as.includes("/")) || PLAYABLE.find((e) => e.data_kind === "npz");
  const link = page.locator(`a[data-run="${npz.id}"]`).first();
  await link.scrollIntoViewIfNeeded();
  expect(pyRequests(reqs)).toEqual([]);
  await link.click();
  await page.waitForFunction((id) => window.__demo.opened && window.__demo.opened.entry === id, npz.id, { timeout: LIVE_BUDGET_MS });
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBe("data-run");
  await page.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id, npz.id);
  await expect(page.locator("#pg-entry")).toHaveValue(npz.id);
  await expect(page.locator("#check-count")).toHaveText(badgeText(npz.variants.skill.counts));
  nearSize(await page.evaluate(() => window.__demo.last.size_px), npz.variants.skill.size_px);
  expect(await page.evaluate(() => document.getElementById("playground").getBoundingClientRect().top)).toBeLessThan(200);
  // The data tab of an .npz entry is a read-only listing; the download is the real file.
  await page.locator("#tab-data").click();
  await expect(page.locator("#code")).toHaveJSProperty("readOnly", true);
  await expect(page.locator("#code")).toHaveValue(new RegExp(npz.npz_listing[0].name));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#dl-data").click()]);
  expect(dl.suggestedFilename()).toMatch(/\.npz$/);
  // A preset link lands on its entry with the preset applied and the native counts.
  const withPreset = manifest.entries.find((e) => (e.presets || []).length);
  const pr = withPreset.presets[withPreset.presets.length - 1];
  const pl = page.locator(`[data-run="${withPreset.id}:${pr.id}"]`).first();
  if (await pl.count()) {
    await pl.scrollIntoViewIfNeeded();
    await runAndWait(page, () => pl.click());
    await expect(page.locator("#pg-entry")).toHaveValue(withPreset.id);
    await expect(page.locator("#check-count")).toHaveText(badgeText(pr.counts));
    await expect(page.locator(".hl .ln.changed")).toHaveCount(pr.edits.length);
  }
  // "Open this step in the playground": the step's script loads as an edited skill.py,
  // runs, and gives the checker counts the ladder shows for that step.
  const st = manifest.steps.steps[2];
  await page.locator("#steps").scrollIntoViewIfNeeded();
  await page.locator("#steps-next").click();
  await page.locator("#steps-next").click();
  await expect(page.locator("#steps-run")).toHaveAttribute("data-step", "2");
  await runAndWait(page, () => page.locator("#steps-run").click());
  await expect(page.locator("#code")).toHaveValue(readFileSync(join(OUT, "matplotlib-demo", st.script), "utf8"));
  await expect(page.locator("#dirty")).toBeVisible();
  await expect(page.locator("#check-count")).toHaveText(badgeText(st.counts));
  record("data_run_csp", w.csp);
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
  await ctx.close();
});

test("runaway code: the watchdog stops it, Python restarts, Run works again", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const w = watch(page);
  await page.goto(PATH);
  await toPlayground(page);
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
  const reqs = [];
  page.on("request", (r) => reqs.push(r.url()));
  await page.goto(PATH);
  await toPlayground(page);
  await expect(page.locator("#start-btn")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(pyRequests(reqs)).toEqual([]); // phones wait for the button, even in view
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
  await toPlayground(page);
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
  await toPlayground(page);
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  const require = createRequire(import.meta.url);
  await page.evaluate(readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const res = await page.evaluate(async () => await window.axe.run(document, { resultTypes: ["violations"] }));
  const bad = res.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  record("axe", { violations: res.violations.map((v) => `${v.impact}: ${v.id} (${v.nodes.length})`) });
  expect(bad.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await ctx.close();
});

// ------------------------------------------------------------------ the page's other sections
// Plan 6.1 to 6.4 and 6.6: everything above the playground works without Python.

const GALLERY = manifest.entries.filter((e) => e.gallery !== false);
const axeRun = async (page) => {
  const require = createRequire(import.meta.url);
  await page.evaluate(readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const res = await page.evaluate(async () => await window.axe.run(document, { resultTypes: ["violations"] }));
  return res.violations;
};
const serious = (vs) => vs.filter((v) => ["serious", "critical"].includes(v.impact))
  .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")})`);

test("sections: pair switcher, step ladder, checker switches, copy, gallery filter and dialog, axe", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  const w = watch(page);
  await page.goto(PATH);

  // Pair switcher: one pair at a time, switched by the chips (CSS :checked, no JS).
  await expect(page.locator("#pair-fig-p3")).toBeVisible();
  await expect(page.locator("#pair-fig-p1")).toBeHidden();
  for (const id of ["p1", "p4", "p3"]) {
    await page.locator(`label[for="pair-${id}"]`).click();
    await expect(page.locator(`#pair-fig-${id}`)).toBeVisible();
    await expect.poll(() => page.$$eval(`#pair-fig-${id} img`, (imgs) => imgs.every((i) => i.complete && i.naturalWidth > 0))).toBe(true);
    for (const o of ["p1", "p3", "p4"].filter((x) => x !== id)) await expect(page.locator(`#pair-fig-${o}`)).toBeHidden();
  }

  // Step ladder: the script turns the list into one stage; buttons, keys and Play move it.
  const steps = manifest.steps.steps;
  const n = steps.length;
  await page.locator("#steps").scrollIntoViewIfNeeded();
  await expect(page.locator("#steps-stage")).toBeVisible();
  await expect(page.locator("#steps-n")).toHaveText(`Step 1 of ${n}`);
  await expect(page.locator("#steps-title")).toHaveText(steps[0].title);
  await page.locator("#steps-next").click();
  await expect(page.locator("#steps-n")).toHaveText(`Step 2 of ${n}`);
  await expect(page.locator("#steps-title")).toHaveText(steps[1].title);
  await page.locator("#steps-range").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#steps-n")).toHaveText(`Step 3 of ${n}`);
  await expect(page.locator("#steps-code pre")).toHaveAttribute("tabindex", "0");
  await page.locator("#steps-prev").click();
  await expect(page.locator("#steps-n")).toHaveText(`Step 2 of ${n}`);
  await page.locator("#steps-range").fill(String(n - 1));
  await expect(page.locator("#steps-title")).toHaveText(steps[n - 1].title);
  await expect(page.locator("#steps-check")).toContainText("clean");
  await page.locator("#steps-range").fill("0");
  await page.locator("#steps-play").click();
  await expect(page.locator("#steps-n")).toHaveText(`Step 2 of ${n}`, { timeout: 5000 });
  await page.locator("#steps-play").click(); // any input stops it
  const stopped = await page.locator("#steps-n").textContent();
  await page.waitForTimeout(2500);
  await expect(page.locator("#steps-n")).toHaveText(stopped);
  await expect.poll(() => page.$eval("#steps-fig img.is-front", (i) => i.complete && i.naturalWidth > 0)).toBe(true);

  // Checker cases: each card switches between the edited and the clean figure.
  for (const c of manifest.critic) {
    const id = `case-${c.entry.toLowerCase()}-${c.preset}`;
    const card = page.locator(`article.case:has(#${id}-edit)`);
    await card.scrollIntoViewIfNeeded();
    await expect(card.locator(".case-fig-edit")).toBeVisible();
    await expect(card.locator(".case-fig-clean")).toBeHidden();
    for (const i of c.issues) await expect(card.locator(".case-report-edit")).toContainText(i.message);
    await card.locator(`label[for="${id}-clean"]`).click();
    await expect(card.locator(".case-fig-clean")).toBeVisible();
    await expect(card.locator(".case-fig-edit")).toBeHidden();
    await expect(card.locator(".case-report-clean")).toBeVisible();
    await card.locator(`label[for="${id}-edit"]`).click();
    await expect(card.locator(".case-fig-edit")).toBeVisible();
  }

  // Copy buttons: the clipboard gets the block's text and the label says so.
  const copyBtn = page.locator('button.copy[data-copy-target="install-cmds"]');
  await copyBtn.scrollIntoViewIfNeeded();
  await copyBtn.click();
  await expect(copyBtn).toContainText("Copied");
  const want = await page.locator("#install-cmds").innerText();
  expect((await page.evaluate(() => navigator.clipboard.readText())).trim()).toBe(want.trim());
  expect(want).toContain("ln -s ~/matplotlib-skill/skills/matplotlib ~/.claude/skills/matplotlib");
  await expect(copyBtn).not.toContainText("Copied", { timeout: 4000 });

  // Gallery filter: one chip per pattern group, plus All and New.
  const groups = await page.$$eval(".gal-group", (gs) => gs.map((g) => g.dataset.group));
  expect(groups).toContain("new");
  const newIds = await page.$$eval('#gal-new .gal-tile', (ts) => ts.map((t) => t.dataset.entry));
  expect(newIds.sort()).toEqual(manifest.entries.filter((e) => e.new).map((e) => e.id).sort());
  for (const g of ["P6-decision-boundary", "P13-confusion-calibration", "new"]) {
    await page.locator(`#gal-filter button[data-filter="${g}"]`).click();
    await expect(page.locator(`#gal-filter button[data-filter="${g}"]`)).toHaveAttribute("aria-pressed", "true");
    const shown = await page.$$eval(".gal-group:not([hidden])", (gs) => gs.map((x) => x.dataset.group));
    expect(shown).toEqual([g]);
    const tiles = await page.locator(".gal-group:not([hidden]) .gal-tile").count();
    await expect(page.locator("#gal-status")).toHaveText(`Showing ${tiles} chart${tiles === 1 ? "" : "s"}.`);
  }
  await page.locator('#gal-filter button[data-filter="all"]').click();
  expect(await page.locator(".gal-group[hidden]").count()).toBe(0);

  // Dialog: opens on a tile, shows the script, Previous / Next, Escape closes, focus returns.
  const tile = page.locator('#gal-P13-confusion-calibration .gal-open').first();
  await tile.scrollIntoViewIfNeeded();
  await tile.click();
  const dlg = page.locator("#gal-dialog");
  await expect(dlg).toBeVisible();
  await expect(page.locator("#gal-d-title")).not.toHaveText("");
  await expect(page.locator("#gal-d-code")).toContainText("sns.set_theme");
  const pos0 = await page.locator("#gal-d-pos").textContent();
  await page.locator("#gal-d-next").click();
  await expect(page.locator("#gal-d-pos")).not.toHaveText(pos0);
  await page.locator("#gal-d-prev").click();
  await expect(page.locator("#gal-d-pos")).toHaveText(pos0);
  const dlgCopy = page.locator('button.copy[data-copy-target="gal-d-code"]');
  await dlgCopy.click();
  await expect(dlgCopy).toContainText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("sns.set_theme");
  const dlgAxe = await axeRun(page);
  record("axe_dialog_1440", dlgAxe.map((v) => `${v.impact}: ${v.id} (${v.nodes.length})`));
  expect(serious(dlgAxe)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  expect(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("gal-open"))).toBe(true);

  // Every gallery entry's tile is on the page, and its image loads.
  const tileIds = await page.$$eval(".gal-group:not(.gal-group--new) .gal-tile[data-entry]", (ts) => ts.map((t) => t.dataset.entry));
  expect(new Set(tileIds)).toEqual(new Set(GALLERY.map((e) => e.id)));
  record("section_csp", w.csp);
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
  await ctx.close();
});

test("no JavaScript: every section renders and the CSS switches still work", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(PATH);
  for (const id of ["top", "steps", "checker", "gallery", "playground", "install", "story"]) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }
  // Hero pair: the first pair's images load; the chips switch pairs with CSS alone.
  await expect.poll(() => page.$$eval("#pair-fig-p3 img", (imgs) => imgs.every((i) => i.complete && i.naturalWidth > 0))).toBe(true);
  await page.locator('label[for="pair-p4"]').click();
  await expect(page.locator("#pair-fig-p4")).toBeVisible();
  await expect(page.locator("#pair-fig-p3")).toBeHidden();
  // Step ladder: a readable ordered list of every step, the stage stays hidden.
  await expect(page.locator("#steps-stage")).toBeHidden();
  await expect(page.locator("#steps-list > li")).toHaveCount(manifest.steps.steps.length);
  await expect(page.locator("#step-0 .step-title")).toBeVisible();
  // Checker cards switch with CSS alone.
  const c = manifest.critic[0];
  const id = `case-${c.entry.toLowerCase()}-${c.preset}`;
  await page.locator(`label[for="${id}-clean"]`).click();
  await expect(page.locator(`article.case:has(#${id}-edit) .case-fig-clean`)).toBeVisible();
  // Gallery: chips are in-page links, tiles link to the full figure.
  await expect(page.locator("#gal-filter a.gal-chip")).toHaveCount(await page.locator(".gal-group").count() + 1);
  const href = await page.locator(".gal-open").first().getAttribute("href");
  expect(href).toMatch(/^img\/.+\.(svg|png)$/);
  expect((await page.request.get(PATH + href)).ok()).toBe(true);
  // Install: commands are selectable text; Copy buttons are hidden.
  await expect(page.locator("#install-cmds")).toContainText("git clone");
  await expect(page.locator("button.copy").first()).toBeHidden();
  await page.screenshot({ path: join(SHOTS, "desktop-nojs-full.png"), fullPage: true });
  await ctx.close();
});

test("accessibility at 390 px: axe-core, no serious or critical violations", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  const w = watch(page);
  await page.goto(PATH);
  await toPlayground(page);
  await expect(page.locator("#start-btn")).toBeVisible();
  const vs = await axeRun(page);
  record("axe_390", vs.map((v) => `${v.impact}: ${v.id} (${v.nodes.length})`));
  expect(serious(vs)).toEqual([]);
  // No horizontal page scroll on a phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
  await ctx.close();
});
