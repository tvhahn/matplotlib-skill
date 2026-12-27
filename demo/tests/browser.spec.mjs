// G5: the real-browser gate for the page: the intro, the playground and the install band.
import { blogRoot } from "./blog-root.mjs";
import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.DEMO_OUT || join(DEMO, "dist");
const SHOTS = join(DEMO, ".cache", "screens");
const manifest = JSON.parse(readFileSync(join(OUT, "matplotlib-demo", "manifest.json"), "utf8"));
// The page opens on `opening` (catalog first_entry: an atlas plate). The pattern tests
// open `hero`, the first pattern entry (P1-femto), from the strip first.
const opening = manifest.entries.find((e) => e.featured) || manifest.entries.find((e) => e.hero);
const hero = manifest.entries.find((e) => e.id === "P1-femto");
const PLAYABLE = manifest.entries.filter((e) => e.playground !== false);
const PATTERNS = PLAYABLE.filter((e) => e.kind !== "plate");
const PLATES = PLAYABLE.filter((e) => e.kind === "plate");
const groupOf = (e) => e.group || e.pattern_file.replace(/\.md$/, "");
const GROUPS = [...new Set(PLAYABLE.map(groupOf))];
const inGroup = (g) => PLAYABLE.filter((e) => groupOf(e) === g);
const LIVE_BUDGET_MS = 90000;
const PATH = "/matplotlib-demo/";
// Visible words of the page, counted by visibleWords(): the static copy is 70 words at 1440
// (up to 3 more while live: the timing and run-state lines), recorded in .cache/g5-facts.json.
// 100, not 75: the limit rose for one thing only, the open plate's use_when caption under
// the panel (.pg-use, about 25 words), which shows what v3 is for (v3 review, item 12).
// Without the caption every state stayed under 75.
const WORD_LIMIT = 100;
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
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
    else if (m.type() === "error" && !blogRoot(m)) errors.push(t);
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("worker", (w) => w.on("console", (m) => {
    const t = m.text();
    if (/Content Security Policy/i.test(t)) csp.push(`worker: ${t}`);
    else if (m.type() === "error") errors.push(`worker: ${t}`);
  }));
  return { errors, csp };
}

// The checker badge, as the build's badge_text() writes it. A warning of shipped code
// (the entry's text, or it with a chip: everything these tests draw) is a note; on the
// visitor's own edits it is "n warn" (sweep.spec item 6).
const badgeText = (c, own = false) => {
  if (c.ERROR === 0 && c.STYLE === 0 && c.WARN === 0) return "✓ clean";
  return [...(c.ERROR ? [`${c.ERROR} error${c.ERROR === 1 ? "" : "s"}`] : []), ...(c.STYLE ? [`${c.STYLE} style`] : []),
    ...(c.WARN ? [own ? `${c.WARN} warn` : `${c.WARN} note${c.WARN === 1 ? "" : "s"}`] : [])].join(" · ");
};

test.describe.configure({ mode: "serial" });

const pyRequests = (reqs) => reqs.filter((u) => /cdn\.jsdelivr\.net|\/worker\.js$/.test(u));
const nearSize = (a, b) => { for (const k of [0, 1]) expect(Math.abs(a[k] - b[k])).toBeLessThanOrEqual(2); };
// app.js sets #run-state[data-state]; a run is over at ok, error or restarted.
const doneRun = (page) => page.waitForFunction(() => /^(ok|error|restarted)$/.test(document.querySelector("#run-state").dataset.state || ""));
async function runAndWait(page, trigger) {
  await page.evaluate(() => { delete document.querySelector("#run-state").dataset.state; });
  await trigger();
  await doneRun(page);
}
const thumb = (page, g) => page.locator(`#pg-pattern [data-group="${g}"]`);
// The strip shows one shelf at a time (atlas.js): the plates on "atlas" (the default),
// the patterns on "everyday". pick() opens a group's thumbnail, switching shelf first
// when it is on the other one.
const shelfOf = (g) => (PLATES.some((e) => groupOf(e) === g) ? "atlas" : "everyday");
async function pick(page, g) {
  const t = thumb(page, g);
  if (!(await t.isVisible())) await page.locator(`.shelf input[value="${shelfOf(g)}"]`).check();
  await t.click();
}
// Open the page, then the pattern hero from the strip (no Python: the manifest and the
// entry's texts load, nothing else).
async function openHero(page) {
  await page.goto(PATH);
  if (opening.id !== hero.id) {
    await pick(page, groupOf(hero));
    await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(hero.id);
  }
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
}
// A static page: the CDN never answers, so Python never arrives and the build's markup stays.
async function staticPage(browser, opts) {
  const ctx = await browser.newContext(opts);
  await ctx.route(/cdn\.jsdelivr\.net/, () => {});
  return { ctx, page: await ctx.newPage() };
}

// Words a visitor sees on the page itself: in <main>, between the blog's header and footer
// (both unchanged blog chrome). A word holds a letter; bare numbers are not words. Not
// counted: code (the editor, the install commands), the dataset <option>s, the strip's
// thumbnail labels, the preset chips (option labels too) and visually hidden text.
function visibleWords(page) {
  return page.evaluate(() => {
    const SKIP = "textarea, .hl, .gutter, pre, select, .thumb-label, .preset, script, noscript, .visually-hidden";
    const words = [];
    const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest(SKIP) || !el.checkVisibility({ visibilityProperty: true })) continue;
      for (const w of n.textContent.split(/\s+/)) if (/[A-Za-z]/.test(w)) words.push(w);
    }
    return words;
  });
}
const rect = (page, sel) => page.$eval(sel, (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });

test("desktop: instant first paint, Python only on Run, edit and run, switch, every entry, CSP", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP); // fresh = cold cache
  const page = await ctx.newPage();
  const w = watch(page);
  const t0 = Date.now();
  const reqs = [];
  page.on("request", (r) => reqs.push(r.url()));
  await page.goto(PATH);

  // Static first paint: the pre-rendered chart, the code and the checker result, from the HTML.
  await expect.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);
  record("first_paint_ms", Date.now() - t0);
  await expect(page.locator("#check-count")).toHaveText(badgeText(opening.variants.skill.counts));
  await expect(page.locator("#timing-ms")).toHaveText("");

  // Nothing loads Python until the visitor asks: not the manifest, not the worker, not the CDN.
  // The line says what loads Python here: on desktop the pointer resting on the code does
  // (intent), and how much comes over the wire (app.js PY_MB, measured).
  await expect(page.locator("#run-state")).toHaveText("Pointing at the code loads Python · 28 MB");
  await page.waitForTimeout(1500);
  expect(pyRequests(reqs)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBeUndefined();
  // Opening the pattern hero from the strip is free too.
  if (opening.id !== hero.id) {
    await pick(page, groupOf(hero));
    await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(hero.id);
  }
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.skill.counts));
  await expect(page.locator("#issues")).toBeHidden(); // nothing to report
  // Picking a chart and flipping the switch are free too.
  await page.locator('#switch [data-file="before"]').click();
  await expect(page.locator("#out-label")).toHaveText("plain.py");
  await page.locator('#switch [data-file="skill"]').click();
  await page.waitForTimeout(500);
  expect(pyRequests(reqs)).toEqual([]);

  // Run is the ask.
  await page.locator("#run").click();
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBe("run");
  const liveMs = Date.now() - t0;
  record("cold_live_ms", liveMs);
  expect(liveMs).toBeLessThanOrEqual(LIVE_BUDGET_MS);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ready");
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
  await expect(page.locator("#timing")).toHaveText(/^live · \d+ ms$/);
  await expect(page.locator("#timing")).toHaveAttribute("title", /CPython 3\.14/);
  await expect(page.locator("#status")).toHaveText("Live ✓");
  record("timing_line", await page.locator("#timing").textContent());

  // Edit and run: a new title reaches the figure (alt text is read back from the figure).
  const code = page.locator("#code");
  const original = await code.inputValue();
  await code.fill(original.replace("Loss Function Usage Across FEMTO Experiments", "A title typed in the browser"));
  await expect(page.locator("#dirty")).toBeVisible();
  await runAndWait(page, () => code.press("Control+Enter"));
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok");
  await expect(page.locator("#out-img")).toHaveAttribute("alt", /A title typed in the browser/);
  await expect(page.locator("#run-error")).toBeHidden();

  // A Python error: named with its line, the line marked, the last good chart kept and dimmed.
  const badLine = original.split("\n").findIndex((l) => l.includes('order = df["category"].tolist()')) + 1;
  await code.fill(original.replace('order = df["category"].tolist()', 'order = df["no_such_column"].tolist()'));
  await runAndWait(page, () => page.locator("#run").click());
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "error");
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
    // An error or a style finding shows its lines; warnings alone wait behind the badge
    // (shown while it is focused).
    await expect(page.locator("#issues")).toBeVisible({ visible: pr.counts.ERROR + pr.counts.STYLE > 0 });
    if (pr.counts.WARN && !(pr.counts.ERROR + pr.counts.STYLE)) {
      await page.locator("#check-count").focus();
      await expect(page.locator("#issues")).toBeVisible();
      await page.locator("#code").focus();
    }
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

  // The switch: plain matplotlib shows the defaults render, its code and its checker result.
  await page.locator("#show-before").click();
  await expect(page.locator("#show-before")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#show-skill")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#out-label")).toHaveText("plain.py");
  await expect(page.locator("#tab-before")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#code")).toHaveValue(/Plain matplotlib defaults/);
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.before.counts));
  await expect(page.locator("#issues li")).toHaveCount(hero.variants.before.issues.length);
  expect(await page.$eval("#out-img", (i) => i.src.startsWith("blob:"))).toBe(true);
  await page.locator("#show-skill").click();
  await expect(page.locator("#out-label")).toHaveText("skill.py");
  await expect(page.locator("#tab-skill")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.skill.counts));

  // Every other pattern entry draws live (.npz ones included) and matches its native
  // checker counts and size; picked with the strip and the dataset select. (The plates
  // have their own test below.)
  const npz = PATTERNS.find((e) => e.data_kind === "npz" && e.data_as.includes("/")) || PATTERNS.find((e) => e.data_kind === "npz");
  for (const e of PATTERNS.filter((x) => x.id !== hero.id)) {
    const last = e.variants.before ? "before" : "skill";
    await pick(page, groupOf(e));
    await expect(thumb(page, groupOf(e))).toHaveAttribute("aria-pressed", "true");
    if ((await page.inputValue("#pg-entry")) !== e.id) await page.selectOption("#pg-entry", e.id);
    await page.waitForFunction(([id, s]) => window.__demo.last && window.__demo.last.entry === id && window.__demo.last.script === s, [e.id, last], { timeout: 60000 });
    await expect(page.locator("#check-count")).toHaveText(badgeText(e.variants.skill.counts));
    await expect(page.locator("#tab-before")).toBeVisible({ visible: !!e.variants.before });
    await expect(page.locator("#switch")).toBeVisible({ visible: !!e.variants.before });
    await expect(page.locator("#pg-entry")).toBeVisible({ visible: inGroup(groupOf(e)).length > 1 });
    // Size: within 2 px of the native render (text metrics differ slightly in WebAssembly;
    // exact parity is G3's job, under its own raster rule).
    if (last === "skill") nearSize(await page.evaluate(() => window.__demo.last.size_px), e.variants.skill.size_px);
    if (e.id === npz.id) {
      // The data tab of an .npz entry is a read-only listing; the download is the real file.
      await page.locator("#tab-data").click();
      await expect(page.locator("#code")).toHaveJSProperty("readOnly", true);
      await expect(page.locator("#code")).toHaveValue(new RegExp(npz.npz_listing[0].name));
      const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#dl-data").click()]);
      expect(dl.suggestedFilename()).toMatch(/\.npz$/);
      await page.locator("#tab-skill").click();
    }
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

// --- scrubbing helpers: scroll a handle into view, then drag it with the mouse ---------
// The centre of the handle span whose text is `tok` on the first editor line containing
// `lineText` (a string handle's span includes its quotes), after scrolling it into view.
async function handleAt(page, lineText, tok) {
  await page.evaluate((lineText) => {
    const ta = document.querySelector("#code");
    const lns = [...document.querySelectorAll("#hl .ln")];
    const k = lns.findIndex((l) => l.textContent.includes(lineText));
    const lh = parseFloat(getComputedStyle(ta).lineHeight);
    ta.scrollTop = Math.max(0, k * lh - ta.clientHeight / 3);
    ta.scrollLeft = 0;
  }, lineText);
  await page.waitForTimeout(80); // the textarea's scroll event syncs the highlight layer
  return page.evaluate(([lineText, tok]) => {
    const ta = document.querySelector("#code");
    const ln = [...document.querySelectorAll("#hl .ln")].find((l) => l.textContent.includes(lineText));
    const sp = ln && [...ln.querySelectorAll(".sc")].find((x) => x.textContent === tok);
    if (!sp) return null;
    const box = document.querySelector("#hl").getBoundingClientRect();
    let r = sp.getBoundingClientRect();
    if (r.right > box.right - 16) { ta.scrollLeft = r.left - box.left - box.width / 2; ta.dispatchEvent(new Event("scroll")); r = sp.getBoundingClientRect(); }
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, [lineText, tok]);
}
async function dragBy(page, at, dx, { steps = 10, dy = 0, before } = {}) {
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (let k = 1; k <= steps; k++) await page.mouse.move(at.x + (dx * k) / steps, at.y + (dy * k) / steps);
  if (before) await before();
  await page.mouse.up();
  await page.waitForTimeout(50);
}
const lineWith = (code, s) => code.split("\n").find((l) => l.includes(s));

test("live: resting on a number starts Python, scrubbing lands live, typing and scrubbing redraw without Run", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const w = watch(page);
  await openHero(page);
  const code = page.locator("#code");
  const original = await code.inputValue();

  // On desktop the pointer resting on the code starts Python (share.js intent), as a
  // person's hand does before a drag; the scrub made meanwhile lands once it is live:
  // figsize 7 -> 10.
  let h = await handleAt(page, "figsize=(7", "7");
  expect(h).not.toBeNull();
  await page.mouse.move(h.x, h.y);
  await expect(page.locator("html")).toHaveAttribute("data-py-start", "intent");
  const editorTop = (await rect(page, "#editor")).top;
  await dragBy(page, h, 15, { steps: 6, before: async () => {
    // The code never moves under the pointer: the "edited" mark takes no row of its own.
    expect((await rect(page, "#editor")).top).toBe(editorTop);
  } });
  await expect(page.locator("#dirty")).toBeVisible();
  expect((await rect(page, "#editor")).top).toBe(editorTop);
  expect(lineWith(await code.inputValue(), "figsize=(")).toContain("figsize=(10, 0.55");
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ready");
  const wide = await page.evaluate(() => window.__demo.results.skill.size_px); // the live start drew the scrubbed code
  expect(wide[0]).toBeGreaterThan(hero.variants.skill.size_px[0] + 300); // 10 in wide, not 7
  await expect(page.locator(".hl .ln.changed")).toHaveCount(1);
  // One Ctrl+Z restores the code from before the drag.
  await code.press("Control+z");
  await expect(code).toHaveValue(original);

  // Live typing: a new title reaches the chart with no Run.
  await code.fill(original.replace("Loss Function Usage Across FEMTO Experiments", "Typed, not run"));
  await expect(page.locator("#out-img")).toHaveAttribute("alt", /Typed, not run/, { timeout: 30000 });
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok");
  expect(await page.$eval("#out-img", (i) => i.src.startsWith("blob:"))).toBe(true);

  // A half-typed edit is quiet: the last good chart stays and the state is "pending";
  // the error and its line show after a pause.
  const alt = await page.locator("#out-img").getAttribute("alt");
  await code.press("Control+End");
  await code.pressSequentially('\nax.set_title("half');
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "pending", { timeout: 10000 });
  await expect(page.locator("#run-error")).toBeHidden();
  await expect(page.locator("#out")).not.toHaveClass(/stale/);
  expect(await page.locator("#out-img").getAttribute("alt")).toBe(alt);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "error", { timeout: 5000 });
  await expect(page.locator("#err-head")).toContainText("SyntaxError");
  await expect(page.locator(".hl .ln.err")).toHaveCount(1);
  await code.pressSequentially('")');
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok", { timeout: 10000 });
  await expect(page.locator("#run-error")).toBeHidden();
  await runAndWait(page, () => page.locator("#reset").click());
  await expect(code).toHaveValue(original);

  // Scrub a float while live: the chart follows during the drag; Escape restores.
  h = await handleAt(page, "fontsize=10.5", "10.5");
  const src0 = await page.$eval("#out-img", (i) => i.src);
  await page.mouse.move(h.x, h.y);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(h.x + k * 5, h.y);
  await expect(page.locator("#scrub-tip")).toBeVisible();
  await expect(page.locator("#scrub-tip")).toHaveText("11.7"); // 12 steps of 0.1
  await expect.poll(() => page.$eval("#out-img", (i) => i.src), { timeout: 20000 }).not.toBe(src0);
  await expect(page.locator("#hl")).toContainText("fontsize=11.7");
  expect(await code.inputValue()).toBe(original); // the textarea changes only on release
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator("#scrub-tip")).toBeHidden();
  await expect(page.locator("#hl")).toContainText("fontsize=10.5");
  expect(await code.inputValue()).toBe(original);

  // Past zero, int and float: linewidth 0.8 -> negative; pad 26 (int) stays an int.
  h = await handleAt(page, "linewidth=0.8", "0.8");
  await dragBy(page, h, -60, { steps: 12 });
  expect(lineWith(await code.inputValue(), "axvline")).toMatch(/linewidth=-0\.4,/);
  await code.press("Control+z");
  h = await handleAt(page, 'weight="semibold", pad=26', "26");
  await dragBy(page, h, 200, { steps: 3 }); // a fast drag
  expect(lineWith(await code.inputValue(), 'weight="semibold", pad=')).toMatch(/pad=66\)/);
  await code.press("Control+z");
  await expect(code).toHaveValue(original);

  // Numbers in strings, f-strings and comments are not handles; a drag there selects.
  const strayHandles = await page.evaluate(() => [...document.querySelectorAll("#hl .sc-num")].filter((s) => !s.classList.contains("tok-number")).length);
  expect(strayHandles).toBe(0);
  const inStrings = await page.evaluate(() => [...document.querySelectorAll("#hl .tok-string, #hl .tok-comment")].filter((s) => s.classList.contains("sc-num")).length);
  expect(inStrings).toBe(0);
  await handleAt(page, ":.1f}%", "2");
  const fpos = await page.evaluate(() => {
    const ln = [...document.querySelectorAll("#hl .ln")].find((l) => l.textContent.includes(":.1f}%"));
    const sp = [...ln.querySelectorAll(".tok-string")].find((s) => s.textContent.includes(":.1f"));
    const ta = document.querySelector("#code");
    const box = document.querySelector("#hl").getBoundingClientRect();
    let r = sp.getBoundingClientRect();
    ta.scrollLeft += r.left - box.left - 40; ta.dispatchEvent(new Event("scroll"));
    r = sp.getBoundingClientRect();
    return { x: r.left + 4, y: r.top + r.height / 2 };
  });
  await page.mouse.move(fpos.x + 60, fpos.y);
  await expect(code).not.toHaveClass(/on-num/); // no resize cursor over a number in a string
  await dragBy(page, fpos, 80);
  expect(await code.inputValue()).toBe(original);
  expect(await page.evaluate(() => { const t = document.querySelector("#code"); return t.selectionEnd - t.selectionStart; })).toBeGreaterThan(5);
  // A drag that starts on a number but goes down is a selection too; a click places the caret.
  h = await handleAt(page, "figsize=(7", "7");
  await dragBy(page, h, 2, { dy: 50, steps: 5 });
  expect(await code.inputValue()).toBe(original);
  expect(await page.evaluate(() => { const t = document.querySelector("#code"); return t.selectionEnd - t.selectionStart; })).toBeGreaterThan(20);
  await page.mouse.click(h.x, h.y);
  expect(await page.evaluate(() => { const t = document.querySelector("#code"); return t.selectionStart === t.selectionEnd; })).toBe(true);
  expect(await code.inputValue()).toBe(original);

  // Keyboard: Alt+Up steps the number at the caret.
  const at = original.indexOf("labelsize=11") + "labelsize=1".length;
  await code.evaluate((t, p) => t.setSelectionRange(p, p), at);
  await code.press("Alt+ArrowUp");
  await code.press("Alt+ArrowUp");
  expect(lineWith(await code.inputValue(), "labelsize=")).toContain("labelsize=13");
  await runAndWait(page, () => page.locator("#reset").click());

  // A boolean's chip toggles it.
  h = await handleAt(page, "legend=False", "False");
  await page.mouse.move(h.x, h.y);
  await expect(page.locator("#scrub-chip")).toBeVisible();
  await expect(page.locator("#scrub-chip")).toHaveText("True");
  await page.locator("#scrub-chip").click();
  expect(lineWith(await code.inputValue(), "legend=")).toContain("legend=True");
  await code.press("Control+z");

  // A palette name opens the skill's palettes; picking one redraws.
  h = await handleAt(page, 'color_palette("Blues_d"', '"Blues_d"');
  await page.mouse.move(h.x, h.y);
  await expect(page.locator("#scrub-chip")).toBeVisible();
  await page.locator("#scrub-chip").click();
  await expect(page.locator("#pal-pop")).toBeVisible();
  expect(await page.$$eval("#pal-pop .pal-opt", (o) => o.map((x) => x.dataset.name))).toEqual(manifest.playground.palettes.map((p) => p.name));
  await page.screenshot({ path: join(SHOTS, "desktop-palette-popover.png") });
  const vs = await axeRun(page); // the popover open, the chip just used
  expect(serious(vs)).toEqual([]);
  await page.locator('#pal-pop [data-name="rocket"]').click();
  await expect(page.locator("#pal-pop")).toBeHidden();
  expect(lineWith(await code.inputValue(), "color_palette(")).toContain('sns.color_palette("rocket", 6)');
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok", { timeout: 20000 });
  await code.press("Control+z");

  // A colour string's chip opens the native picker; its value lands in the code.
  h = await handleAt(page, "ax.axvline", '"lightgrey"');
  await page.mouse.move(h.x, h.y);
  await expect(page.locator("#scrub-chip")).toBeVisible();
  await page.locator("#scrub-chip").click();
  await page.locator("#scrub-color").evaluate((c) => {
    c.value = "#d73027";
    c.dispatchEvent(new Event("input", { bubbles: true }));
    c.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(lineWith(await code.inputValue(), "axvline")).toContain('color="#d73027"');
  await page.keyboard.press("Escape"); // closes the native picker where one opened
  await runAndWait(page, () => page.locator("#reset").click());

  // data.csv numbers scrub too, and redraw skill.py.
  await page.locator("#tab-data").click();
  const data = await code.inputValue();
  // The first row's percent (28.1786941580756): a long float steps by 0.1 and is the top bar.
  const d = await page.evaluate(() => { const sp = [...document.querySelectorAll("#hl .sc-num")].find((x) => x.textContent.startsWith("28.")); const r = sp.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, t: sp.textContent }; });
  const alt0 = await page.locator("#out-img").getAttribute("alt");
  await dragBy(page, d, 200, { steps: 8 });
  expect(await code.inputValue()).toContain("\nCombined\",32.2\n"); // 28.2 + 40 steps of 0.1
  await expect(page.locator("#out-img")).not.toHaveAttribute("alt", alt0, { timeout: 20000 });
  await expect(page.locator("#out-label")).toHaveText("skill.py");
  await page.screenshot({ path: join(SHOTS, "desktop-data-scrub.png") });
  expect(w.errors).toEqual([]);
  expect(w.csp).toEqual([]);
  await ctx.close();
});

test("runaway code: the watchdog stops it, Python restarts, Run works again", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const w = watch(page);
  await openHero(page);
  await page.locator("#run").click();
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  await page.locator("#code").fill("while True:\n    pass\n");
  const t = Date.now();
  await runAndWait(page, () => page.locator("#run").click());
  await expect(page.locator("#err-head")).toContainText("ran for more than 20 s");
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "restarted", { timeout: 120000 });
  record("watchdog_recovery_ms", Date.now() - t);
  await runAndWait(page, () => page.locator("#reset").click());
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok");
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.skill.counts));
  expect(w.errors).toEqual([]);
  await ctx.close();
});

test("phone: nothing loads until Run; typing alone does not start Python", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  const w = watch(page);
  const reqs = [];
  page.on("request", (r) => reqs.push(r.url()));
  await page.goto(PATH);
  await expect(page.locator("#code")).toHaveValue(new RegExp(`^${opening.kind === "plate" ? "# /// script" : "#"}`));
  await expect(page.locator("#run-state")).toHaveText("Run loads Python · 28 MB");
  // The editor opens at the plate's first adaptable line (manifest adapt_line), unfocused.
  if (opening.adapt_line > 1) {
    const top = await page.evaluate(() => { const ta = document.querySelector("#code"); const cs = getComputedStyle(ta); return Math.round((ta.scrollTop - parseFloat(cs.paddingTop)) / parseFloat(cs.lineHeight)) + 1; });
    expect(top).toBe(opening.adapt_line);
    expect(await page.evaluate(() => document.activeElement === document.querySelector("#code"))).toBe(false);
  }
  await page.locator("#code").focus();
  await page.keyboard.type("# a note\n");
  await page.waitForTimeout(1500);
  expect(pyRequests(reqs).filter((u) => !u.includes("manifest.json"))).toEqual([]);
  await page.locator("#run").tap();
  await expect(page.locator("#live-chip")).toBeVisible({ timeout: LIVE_BUDGET_MS });
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  expect(w.errors).toEqual([]);
  expect(w.csp).toEqual([]);
  await ctx.close();
});

test("desktop: focusing the code to type starts Python before the first keystroke", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.locator("#code").focus();
  // Focus is intent (share.js): Python is on its way before anything is typed.
  await expect(page.locator("html")).toHaveAttribute("data-py-start", "intent");
  await page.keyboard.type("# a note\n");
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBe("intent");
  await expect(page.locator("#out-img")).toHaveAttribute("src", /^blob:/, { timeout: 30000 });
  await ctx.close();
});

test("failure: CDN unreachable keeps the static page and says so", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  await ctx.route(/cdn\.jsdelivr\.net/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.locator("#run").click();
  await expect(page.locator("#failed")).toBeVisible({ timeout: 60000 });
  await expect(page.locator("#failed")).toContainText("Details:");
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "failed");
  await expect(page.locator("#run-state")).toHaveText("Python could not load (network or blocker). Run tries again.");
  expect(await page.$eval("#out-img", (i) => i.naturalWidth > 0 && !i.src.startsWith("blob:"))).toBe(true);
  await page.screenshot({ path: join(SHOTS, "desktop-failed.png") });
  await ctx.close();
});

test("layout: the strip picks groups, the switch, few words, the first viewport holds the bench", async ({ browser }) => {
  const { ctx, page } = await staticPage(browser, DESKTOP);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const w = watch(page);
  await page.goto(PATH);
  await expect.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);

  // Words: under the limit as the page loads.
  const words = await visibleWords(page);
  record("visible_words_1440", { count: words.length, words: words.join(" ") });
  expect(words.length).toBeLessThan(WORD_LIMIT);

  // The first viewport at 1440x900: the H1, the strip, the editor's top, the whole chart
  // and the whole bench (presets, switch, checker and downloads included; a list of
  // checker issues may run below), for the first entry and for a tall and a wide one.
  const inView = async (label) => {
    const h1 = await rect(page, "#top-h");
    const strip = await rect(page, "#pg-pattern");
    const editor = await rect(page, "#editor");
    const img = await rect(page, "#out-img");
    const foot = await rect(page, ".code-foot"); // run state and presets
    const row = await rect(page, ".out-row"); // switch, checker, downloads
    const geo = { h1, strip, editor_top: editor.top, img, code_foot_bottom: foot.bottom, row_bottom: row.bottom };
    record(`geometry_1440_${label}`, geo);
    expect(h1.top).toBeGreaterThanOrEqual(0);
    expect(h1.bottom).toBeLessThanOrEqual(900);
    expect(strip.bottom).toBeLessThanOrEqual(900);
    expect(editor.top).toBeLessThan(900 - 100);
    expect(img.top).toBeGreaterThanOrEqual(0);
    expect(img.bottom).toBeLessThanOrEqual(900);
    expect(row.bottom).toBeLessThanOrEqual(900);
    expect(foot.bottom).toBeLessThanOrEqual(900);
  };
  await inView(opening.id);
  const area = (e) => e.variants.skill.size_px[1] / e.variants.skill.size_px[0];
  const tall = [...PLAYABLE].sort((a, b) => area(b) - area(a))[0];
  const wide = [...PLAYABLE].sort((a, b) => area(a) - area(b))[0];
  for (const e of [tall, wide]) {
    await pick(page, groupOf(e));
    await expect(thumb(page, groupOf(e))).toHaveAttribute("aria-pressed", "true");
    if ((await page.inputValue("#pg-entry")) !== e.id) await page.selectOption("#pg-entry", e.id);
    await expect(page.locator("#out-img")).toHaveAttribute("src", e.variants.skill.prerender);
    await expect.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);
    await inView(e.id);
  }

  // The strip: one thumbnail per group, each selects its group's first entry.
  await expect(page.locator("#pg-pattern [data-group]")).toHaveCount(GROUPS.length);
  for (const g of GROUPS) {
    await pick(page, g);
    await expect(thumb(page, g)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('#pg-pattern [aria-pressed="true"]')).toHaveCount(1);
    const lead = inGroup(g)[0];
    await expect(page.locator("#pg-entry")).toHaveValue(lead.id);
    await expect(page.locator("#pg-entry")).toBeVisible({ visible: inGroup(g).length > 1 });
    await expect(page.locator("#out-img")).toHaveAttribute("src", lead.variants.skill.prerender);
    await expect(page.locator("#check-count")).toHaveText(badgeText(lead.variants.skill.counts));
    // The switch exists only with a plain script; without one it is hidden.
    await expect(page.locator("#switch")).toBeVisible({ visible: !!lead.variants.before });
  }
  // The switch before Python: the plain pre-render, its code and its checker counts.
  const withPlain = PLAYABLE.find((e) => e.variants.before && e.id !== opening.id);
  await pick(page, groupOf(withPlain));
  if ((await page.inputValue("#pg-entry")) !== withPlain.id) await page.selectOption("#pg-entry", withPlain.id);
  await page.locator("#show-before").click();
  await expect(page.locator("#out-img")).toHaveAttribute("src", withPlain.variants.before.prerender);
  await expect(page.locator("#tab-before")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#check-count")).toHaveText(badgeText(withPlain.variants.before.counts));
  await page.locator("#show-skill").click();
  await expect(page.locator("#out-img")).toHaveAttribute("src", withPlain.variants.skill.prerender);
  const noPlain = PLAYABLE.find((e) => !e.variants.before);
  await pick(page, groupOf(noPlain));
  if ((await page.inputValue("#pg-entry")) !== noPlain.id) await page.selectOption("#pg-entry", noPlain.id);
  await expect(page.locator("#switch")).toBeHidden();
  await expect(page.locator("#tab-before")).toBeHidden();

  // Copy: the clipboard gets the install commands and the label says so.
  const copyBtn = page.locator('button.copy[data-copy-target="install-cmds"]');
  await copyBtn.scrollIntoViewIfNeeded();
  await copyBtn.click();
  await expect(copyBtn).toContainText("Copied");
  const want = await page.locator("#install-cmds").innerText();
  expect((await page.evaluate(() => navigator.clipboard.readText())).trim()).toBe(want.trim());
  // The install commands are the README's (skill v3 at 3d1e827): agents' folder and Claude Code's.
  expect(want).toContain('ln -s "$PWD/matplotlib-skill/skills/matplotlib" ~/.agents/skills/matplotlib');
  expect(want).toContain('ln -s "$PWD/matplotlib-skill/skills/matplotlib" ~/.claude/skills/matplotlib');
  await expect(copyBtn).not.toContainText("Copied", { timeout: 4000 });
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
  await ctx.close();
});

test("shelves and the full-size view: Atlas first, Everyday holds the patterns, the view opens and closes", async ({ browser }) => {
  const { ctx, page } = await staticPage(browser, DESKTOP);
  const w = watch(page);
  await page.goto(PATH);
  const everydayFirst = manifest.entries.find((e) => e.hero);
  const entryId = () => page.evaluate(() => window.Playground.entry().id);
  const shownGroups = () => page.$$eval("#pg-pattern .thumb", (ts) => ts.filter((t) => t.getClientRects().length).map((t) => t.dataset.group));
  // Atlas is the default shelf: its thumbnails show, the patterns' do not.
  await expect(page.locator('.shelf input[value="atlas"]')).toBeChecked();
  expect(await shownGroups()).toEqual(GROUPS.filter((g) => shelfOf(g) === "atlas"));
  // Everyday: the patterns; the catalog's hero opens (pre-publish sweep, item 13), with its plain-matplotlib switch.
  await page.locator('.shelf input[value="everyday"]').check();
  expect(await shownGroups()).toEqual(GROUPS.filter((g) => shelfOf(g) === "everyday"));
  await expect.poll(entryId).toBe(everydayFirst.id);
  await expect(page.locator("#switch")).toBeVisible({ visible: !!everydayFirst.variants.before });
  // Back to Atlas: the plate that was open comes back. The arrow keys move between shelves.
  await page.locator('.shelf input[value="atlas"]').check();
  await expect.poll(entryId).toBe(opening.id);
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('.shelf input[value="everyday"]')).toBeChecked();
  await expect.poll(entryId).toBe(everydayFirst.id);
  // A chart opened on the other shelf (as a link or your CSV does) moves the switch there.
  await page.evaluate((id) => window.Playground.selectEntry(id), opening.id);
  await expect(page.locator('.shelf input[value="atlas"]')).toBeChecked();
  await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "atlas");

  // The full-size view: the button under the panel opens a modal with the same picture.
  const open = page.locator(".full-open");
  const dlg = page.locator(".pg-full");
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(dlg).toBeVisible();
  expect(await page.$eval(".full-img", (i) => i.src)).toBe(await page.$eval("#out-img", (i) => i.src));
  // Zoomed, the picture is at least its own pixel size.
  await page.locator(".full-zoom").click();
  await expect(page.locator(".full-zoom")).toHaveAttribute("aria-pressed", "true");
  const [zw, nw] = await page.$eval(".full-img", (i) => [i.getBoundingClientRect().width, i.naturalWidth]);
  expect(zw).toBeGreaterThanOrEqual(nw - 1);
  // Escape closes it and focus goes back to the button; a click on the figure opens it too.
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await expect(open).toBeFocused();
  await page.locator("#out-img").click();
  await expect(dlg).toBeVisible();
  const vs = await axeRun(page);
  record("axe_full_view", vs.map((v) => `${v.impact}: ${v.id} (${v.nodes.length})`));
  expect(serious(vs)).toEqual([]);
  await page.locator(".full-close").click();
  await expect(dlg).toBeHidden();

  // The shelf follows the chart however it opens: a share link to a pattern...
  const shelf = page.locator("#playground");
  const pat = PATTERNS.find((e) => groupOf(e) !== groupOf(PATTERNS[0]));
  const onShelf = async (e) => {
    await expect.poll(entryId).toBe(e.id);
    await expect(shelf).toHaveAttribute("data-shelf", shelfOf(groupOf(e)));
    await expect(thumb(page, groupOf(e))).toBeVisible();
    await expect(thumb(page, groupOf(e))).toHaveAttribute("aria-pressed", "true");
  };
  await page.goto(`${PATH}#mpl=0.${Buffer.from(JSON.stringify({ v: 1, e: pat.id })).toString("base64url")}`);
  await onShelf(pat);
  // ...a reload that brings it back (the session keep)...
  await page.reload();
  await onShelf(pat);
  // ...and a CSV given while the atlas shows: plates take none, so an everyday chart opens.
  await page.locator('.shelf input[value="atlas"]').check();
  await onShelf(opening);
  await page.evaluate(() => window.OwnData.useText("year,value\n2001,3\n2002,5\n2003,4\n2004,6\n", "drop.csv"));
  await expect(page.locator("html")).toHaveAttribute("data-owndata", "1");
  await expect(shelf).toHaveAttribute("data-shelf", "everyday");
  await expect.poll(() => page.evaluate(() => window.Playground.entry().kind || "pattern")).toBe("pattern");
  await expect(page.locator('#pg-pattern .thumb[aria-pressed="true"]')).toBeVisible();
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
  await ctx.close();
});

test("words after Python is live stay under the limit", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.locator("#run").click();
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ready");
  const words = await visibleWords(page);
  record("visible_words_1440_live", { count: words.length, words: words.join(" ") });
  expect(words.length).toBeLessThan(WORD_LIMIT);
  await ctx.close();
});

test("noscript: static chart, strip and the message", async ({ browser }) => {
  const ctx = await browser.newContext({ ...DESKTOP, javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(PATH);
  // Playwright's JS-off mode stops script execution, but Chromium still parses <noscript>
  // as raw text in that mode, so the message is checked in the markup, not on screen.
  const html = await (await page.request.get(PATH)).text();
  expect(html).toMatch(/<noscript><p class="failed">JavaScript is off, so Python can't run here\./);
  for (const id of ["top", "playground", "install"]) await expect(page.locator(`#${id}`)).toBeVisible();
  await expect(page.locator("#live-chip")).toBeHidden();
  await expect(page.locator("#loader")).toBeHidden();
  await expect.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);
  // The eager thumbnails have loaded (lazy ones load as the strip scrolls).
  await expect.poll(() => page.$$eval("#pg-pattern img:not([loading=lazy])", (imgs) => imgs.every((i) => i.complete && i.naturalWidth > 0))).toBe(true);
  expect(await page.locator("#code").inputValue()).toBe(readFileSync(join(OUT, "matplotlib-demo", opening.variants.skill.script), "utf8"));
  // Install: commands are selectable text; Copy buttons are hidden.
  await expect(page.locator("#install-cmds")).toContainText("git clone");
  await expect(page.locator("button.copy").first()).toBeHidden();
  await page.screenshot({ path: join(SHOTS, "desktop-noscript.png"), fullPage: true });
  await ctx.close();
});

// Atlas plates: the default plate draws live as written; a "pause" plate redraws a
// typed edit after a pause and without the checker, and Run checks it; a "run" plate
// that needs scipy waits for Run, then loads scipy and draws.
const pausePlate = PLATES.find((e) => e.live === "pause" && !e.needs.length && e.data_tab === "edit");
const runPlate = [...PLATES].filter((e) => e.live === "run" && e.needs.includes("scipy"))
  .sort((a, b) => a.watchdog_ms - b.watchdog_ms)[0];
test("plates: the default plate draws live as written, a pause plate, a scipy plate on Run", async ({ browser }) => {
  test.setTimeout(480000);
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const w = watch(page);
  await page.goto(PATH);
  const shipped = (e) => readFileSync(join(OUT, "matplotlib-demo", e.variants.skill.script), "utf8");
  // The editor holds the plate file byte for byte, before and after the manifest loads.
  expect(await page.locator("#code").inputValue()).toBe(shipped(opening));
  await expect(page.locator("#tab-skill")).toHaveText(`${opening.id}.py`);
  await expect(page.locator("#tab-before")).toBeHidden();
  await expect(page.locator("#switch")).toBeHidden();
  await expect(page.locator("#out-img")).toHaveAttribute("src", opening.variants.skill.prerender);
  await page.locator("#run").click();
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ready");
  expect(await page.evaluate(() => window.Playground.text("skill"))).toBe(shipped(opening));
  await expect(page.locator("#dirty")).toBeHidden();
  const last = await page.evaluate(() => window.__demo.last);
  expect(last.entry).toBe(opening.id);
  expect(last.counts).toEqual(opening.variants.skill.counts); // live == native, free look
  expect(last.size_px).toEqual(opening.png.size_px); // the script's own PNG, not a re-crop
  await expect(page.locator("#check-count")).toHaveText(badgeText(opening.variants.skill.counts));
  expect(await page.$eval("#out-img", (i) => i.src.startsWith("blob:") && i.naturalWidth > 0)).toBe(true);
  // The data tab is the plate's own file; an edit to it reaches the run.
  if (opening.data_tab === "edit") {
    await page.locator("#tab-data").click();
    await expect(page.locator("#tab-data")).toHaveText(opening.data_as.split("/").pop());
    await expect.poll(() => page.locator("#code").inputValue()).toBe(readFileSync(join(OUT, "matplotlib-demo", opening.data), "utf8"));
    if (opening.id === "climate-poster") {
      // A data edit reaches the run: one hot month in 1880 breaks the plate's own check.
      // As a paste does: one input event (Playwright's fill takes minutes on 1,765 lines).
      await page.locator("#code").evaluate((ta) => {
        ta.value = ta.value.replace("\n1880,1,-0.19\n", "\n1880,1,40.0\n");
        ta.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
      });
      await runAndWait(page, () => page.locator("#run").click());
      await expect(page.locator("#err-head")).toContainText("the title is no longer true");
      await runAndWait(page, () => page.locator("#reset").click());
      await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok");
    }
    await page.locator("#tab-skill").click();
  }
  // The download is the plate file as it is.
  const [py] = await Promise.all([page.waitForEvent("download"), page.locator("#dl-py").click()]);
  expect(py.suggestedFilename()).toBe(`${opening.id}.py`);
  expect(readFileSync(await py.path(), "utf8")).toBe(shipped(opening));

  // A "pause" plate: typing redraws after a pause, unchecked; Run checks.
  await pick(page, pausePlate.id);
  await page.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id, pausePlate.id, { timeout: 60000 });
  await expect(page.locator("#check-count")).toHaveText(badgeText(pausePlate.variants.skill.counts));
  const src0 = await page.$eval("#out-img", (i) => i.src);
  const code = page.locator("#code");
  await code.focus();
  await code.press("Control+End");
  await page.keyboard.type("\n# a note\n");
  await page.waitForTimeout(600); // inside the pause: nothing has run
  expect(await page.$eval("#out-img", (i) => i.src)).toBe(src0);
  await expect.poll(() => page.$eval("#out-img", (i) => i.src), { timeout: 60000 }).not.toBe(src0);
  await runAndWait(page, () => page.locator("#run").click());
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok");
  await expect(page.locator("#check-count")).toHaveText(badgeText(pausePlate.variants.skill.counts));

  // A "run" plate that needs scipy: opening and typing draw nothing; Run loads scipy, draws.
  const reqs = [];
  page.on("request", (r) => reqs.push(r.url()));
  await pick(page, runPlate.id);
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(runPlate.id);
  await expect(page.locator("#out-img")).toHaveAttribute("src", runPlate.variants.skill.prerender);
  await code.focus();
  await code.press("Control+End");
  await page.keyboard.type("\n# a note\n");
  await page.waitForTimeout(1500);
  await expect(page.locator("#run")).toHaveClass(/nudge/);
  await expect(page.locator("#out-img")).toHaveAttribute("src", runPlate.variants.skill.prerender);
  expect(reqs.some((u) => /scipy/.test(u))).toBe(false);
  const t0 = Date.now();
  await runAndWait(page, () => page.locator("#run").click());
  record("scipy_plate_run_ms", { plate: runPlate.id, ms: Date.now() - t0 });
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok");
  expect(reqs.some((u) => /scipy-.*\.whl/.test(u))).toBe(true);
  expect(await page.evaluate(() => window.__demo.last)).toMatchObject({ entry: runPlate.id, counts: runPlate.variants.skill.counts, size_px: runPlate.png.size_px });
  await expect(page.locator("#run")).not.toHaveClass(/nudge/);
  expect(w.errors).toEqual([]);
  expect(w.csp).toEqual([]);
  await ctx.close();

  // Run pressed while Python loads (the code's focus started it): the "run" plate draws.
  const ctx2 = await browser.newContext(DESKTOP);
  const p2 = await ctx2.newPage();
  const w2 = watch(p2);
  await p2.goto(PATH);
  await pick(p2, runPlate.id);
  await expect.poll(() => p2.evaluate(() => window.Playground.entry().id)).toBe(runPlate.id);
  await p2.locator("#code").focus();
  await expect(p2.locator("html")).toHaveAttribute("data-py-start", "intent");
  await p2.locator("#run").click();
  await expect(p2.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS + runPlate.watchdog_ms });
  expect(await p2.evaluate(() => window.__demo.last && window.__demo.last.entry)).toBe(runPlate.id);
  expect(w2.errors).toEqual([]);
  await ctx2.close();
});

const axeRun = async (page) => {
  const require = createRequire(import.meta.url);
  await page.evaluate(readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const res = await page.evaluate(async () => await window.axe.run(document, { resultTypes: ["violations"] }));
  return res.violations;
};
const serious = (vs) => vs.filter((v) => ["serious", "critical"].includes(v.impact))
  .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")})`);

test("accessibility: axe-core, no serious or critical violations, live at 1440", async ({ browser }) => {
  // axe is evaluated over the DevTools protocol, which the page CSP does not govern,
  // so this runs on the real, CSP-enforced page after it has gone live.
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await openHero(page);
  await page.locator("#run").click();
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  await page.locator("#show-before").click(); // the issues list is on screen too
  await expect(page.locator("#issues")).toBeVisible();
  const vs = await axeRun(page);
  record("axe", { violations: vs.map((v) => `${v.impact}: ${v.id} (${v.nodes.length})`) });
  expect(serious(vs)).toEqual([]);
  await ctx.close();
});

test("phone at 390x844: first viewport, axe, no sideways page scroll", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  const w = watch(page);
  await page.goto(PATH);
  const h1 = await rect(page, "#top-h");
  const strip = await rect(page, "#pg-pattern");
  const img = await rect(page, "#out-img");
  const editor = await rect(page, "#editor");
  record("geometry_390", { h1, strip, img, editor_top: editor.top });
  expect(h1.top).toBeGreaterThanOrEqual(0);
  expect(h1.bottom).toBeLessThanOrEqual(844);
  expect(strip.bottom).toBeLessThanOrEqual(844);
  // On a phone the chart comes first, large, and the code under it: the first viewport
  // holds most of the chart (at least 300 px of it, full width), the editor follows it.
  expect(img.top).toBeLessThan(844 - 300);
  expect(img.right - img.left).toBeGreaterThan(390 - 40);
  expect(editor.top).toBeGreaterThan(img.bottom);
  const words = await visibleWords(page);
  record("visible_words_390", words.length);
  expect(words.length).toBeLessThan(WORD_LIMIT);
  const vs = await axeRun(page);
  record("axe_390", vs.map((v) => `${v.impact}: ${v.id} (${v.nodes.length})`));
  expect(serious(vs)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
  await ctx.close();
});
