// G5: the real-browser gate for the page: the intro, the playground and the install band.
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
const GROUPS = [...new Set(PLAYABLE.map(groupOf))];
const inGroup = (g) => PLAYABLE.filter((e) => groupOf(e) === g);
const LIVE_BUDGET_MS = 90000;
const PATH = "/matplotlib-demo/";
// Visible static words of the page, counted by visibleWords().
// Static copy is 68 words; the live timing and run-state lines add up to 3 depending on when Python arrives.
const WORD_LIMIT = 75;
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

// The checker badge, as the build's badge_text() writes it.
const badgeText = (c) => {
  const warn = c.WARN ? [`${c.WARN} warn`] : [];
  if (c.ERROR === 0 && c.STYLE === 0) return ["✓ clean", ...warn].join(" · ");
  const parts = [...(c.ERROR ? [`${c.ERROR} error${c.ERROR === 1 ? "" : "s"}`] : []), ...(c.STYLE ? [`${c.STYLE} style`] : [])];
  return [...parts, ...warn].join(" · ");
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
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
  await expect(page.locator("#check-count")).toHaveText(badgeText(hero.variants.skill.counts));
  await expect(page.locator("#issues")).toBeHidden(); // nothing to report
  await expect(page.locator("#timing-ms")).toHaveText("");

  // Nothing loads Python until the visitor asks: not the manifest, not the worker, not the CDN.
  await expect(page.locator("#run-state")).toHaveText("Run loads Python · 30 MB");
  await page.waitForTimeout(1500);
  expect(pyRequests(reqs)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBeUndefined();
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
    await expect(page.locator("#issues")).toBeVisible({ visible: pr.counts.ERROR + pr.counts.WARN + pr.counts.STYLE > 0 });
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

  // Every other playground entry draws live (.npz ones included) and matches its native
  // checker counts and size; picked with the strip and the dataset select.
  const npz = PLAYABLE.find((e) => e.data_kind === "npz" && e.data_as.includes("/")) || PLAYABLE.find((e) => e.data_kind === "npz");
  for (const e of PLAYABLE.filter((x) => x.id !== hero.id)) {
    const last = e.variants.before ? "before" : "skill";
    await thumb(page, groupOf(e)).click();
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

test("runaway code: the watchdog stops it, Python restarts, Run works again", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const w = watch(page);
  await page.goto(PATH);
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
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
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

test("desktop: the first edit starts Python", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.locator("#code").focus();
  await page.keyboard.type("# a note\n");
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_BUDGET_MS });
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBe("edit");
  await ctx.close();
});

test("failure: CDN unreachable keeps the static page and says so", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  await ctx.route(/cdn\.jsdelivr\.net/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.locator("#run").click();
  await expect(page.locator("#failed")).toBeVisible({ timeout: 60000 });
  await expect(page.locator("#failed")).toContainText("pre-rendered");
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "failed");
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
  await inView(hero.id);
  const area = (e) => e.variants.skill.size_px[1] / e.variants.skill.size_px[0];
  const tall = [...PLAYABLE].sort((a, b) => area(b) - area(a))[0];
  const wide = [...PLAYABLE].sort((a, b) => area(a) - area(b))[0];
  for (const e of [tall, wide]) {
    await thumb(page, groupOf(e)).click();
    if ((await page.inputValue("#pg-entry")) !== e.id) await page.selectOption("#pg-entry", e.id);
    await expect(page.locator("#out-img")).toHaveAttribute("src", e.variants.skill.prerender);
    await expect.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);
    await inView(e.id);
  }

  // The strip: one thumbnail per group, each selects its group's first entry.
  await expect(page.locator("#pg-pattern [data-group]")).toHaveCount(GROUPS.length);
  for (const g of GROUPS) {
    await thumb(page, g).click();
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
  const withPlain = PLAYABLE.find((e) => e.variants.before && e.id !== hero.id);
  await thumb(page, groupOf(withPlain)).click();
  if ((await page.inputValue("#pg-entry")) !== withPlain.id) await page.selectOption("#pg-entry", withPlain.id);
  await page.locator("#show-before").click();
  await expect(page.locator("#out-img")).toHaveAttribute("src", withPlain.variants.before.prerender);
  await expect(page.locator("#tab-before")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#check-count")).toHaveText(badgeText(withPlain.variants.before.counts));
  await page.locator("#show-skill").click();
  await expect(page.locator("#out-img")).toHaveAttribute("src", withPlain.variants.skill.prerender);
  const noPlain = PLAYABLE.find((e) => !e.variants.before);
  await thumb(page, groupOf(noPlain)).click();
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
  expect(want).toContain("ln -s ~/matplotlib-skill/skills/matplotlib ~/.claude/skills/matplotlib");
  await expect(copyBtn).not.toContainText("Copied", { timeout: 4000 });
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
  await expect.poll(() => page.$$eval("#pg-pattern img", (imgs) => imgs.every((i) => i.complete && i.naturalWidth > 0))).toBe(true);
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
  // Install: commands are selectable text; Copy buttons are hidden.
  await expect(page.locator("#install-cmds")).toContainText("git clone");
  await expect(page.locator("button.copy").first()).toBeHidden();
  await page.screenshot({ path: join(SHOTS, "desktop-noscript.png"), fullPage: true });
  await ctx.close();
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
  await page.goto(PATH);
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
  const editor = await rect(page, "#editor");
  record("geometry_390", { h1, strip, editor_top: editor.top });
  expect(h1.top).toBeGreaterThanOrEqual(0);
  expect(h1.bottom).toBeLessThanOrEqual(844);
  expect(strip.bottom).toBeLessThanOrEqual(844);
  expect(editor.top).toBeLessThan(844 - 60);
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
