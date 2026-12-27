// Atlas plates in a real browser with real Pyodide: their "Try" chips (catalog
// plates.<slug>.presets), scrubbing their numbers and colours under each live policy, and
// the proof control (proof.js: the skill's proof.py run on the figure on view).
//   cd demo && DEMO_PORT=8846 npx playwright test plates.spec.mjs   (DEMO_OUT=<build dir> for another build)
import { blogRoot } from "./blog-root.mjs";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = join(DEMO, "..");
const OUT = process.env.DEMO_OUT || join(DEMO, "dist");
const SHIP = join(OUT, "matplotlib-demo");
const PATH = "/matplotlib-demo/";
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const LIVE_MS = 180000;
const manifest = JSON.parse(readFileSync(join(SHIP, "manifest.json"), "utf8"));
const PLATES = manifest.entries.filter((e) => e.kind === "plate");
const plate = (id) => PLATES.find((e) => e.id === id);
// 100, not 75: the limit rose for one thing only, the open plate's use_when caption under
// the panel (.pg-use, about 25 words), which shows what v3 is for (v3 review, item 12).
// Without the caption every state stayed under 75.
const WORD_LIMIT = 100;

function watch(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !blogRoot(m)) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
async function open(browser) {
  const ctx = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  // Every draw, as the page reports it.
  await page.evaluate(() => {
    // Any CSP refusal (proof-sheet.js adds its rules through the CSSOM, which the CSP's
    // style-src 'self' allows; an injected <style> or style attribute would land here).
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    window.__ev = [];
    window.Playground.on("result", (r) => window.__ev.push({ entry: r.entry, script: r.script, checked: r.checked, reason: r.reason, counts: r.counts }));
  });
  return { ctx, page, errors };
}
const goLive = async (page) => {
  await page.click("#run");
  await page.waitForFunction(() => document.documentElement.dataset.live === "1", null, { timeout: LIVE_MS });
};
const events = (page) => page.evaluate(() => window.__ev.length);
const settled = (page) => page.waitForFunction(() => {
  const s = document.getElementById("run-state").dataset.state;
  return s !== "running" && !document.getElementById("out").classList.contains("running");
}, null, { timeout: 120000 });
async function openPlate(page, id) {
  await page.evaluate((id) => window.Playground.selectEntry(id), id);
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(id);
}
// Drag a number handle sideways with the mouse, as a visitor scrubs it.
async function scrub(page, start, steps = 10) {
  const p = await page.evaluate((start) => {
    const ed = window.Playground.editor;
    const h = ed.handles.find((x) => x.start === start);
    // The page scrolls to the editor; the editor scrolls to the line (scrolling the span
    // itself into view would also scroll the highlight layer away from the textarea).
    document.getElementById("code").scrollIntoView({ block: "center" });
    ed.reveal(h.line);
    const r = ed.spanOf(h).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, start);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (let k = 1; k <= steps; k++) { await page.mouse.move(p.x + k * 5, p.y); await page.waitForTimeout(40); }
  await page.mouse.up();
}
// The first number after "figsize=(" (its width).
const figsizeHandle = (page) => page.evaluate(() => {
  const ed = window.Playground.editor;
  const at = ed.value.search(/figsize=\(/);
  const h = ed.handles.find((x) => x.kind === "num" && x.start > at);
  return { start: h.start, text: h.text };
});

// ------------------------------------------------------------------------- presets

// Presets are optional (a plate new to the skill has none until the catalog gives it some).
test("plate presets: at most three, short labels, each edit applying once", () => {
  expect(PLATES.filter((e) => e.presets.length).length).toBeGreaterThan(0);
  for (const e of PLATES) {
    expect(e.presets.length, e.id).toBeLessThanOrEqual(3);
    const code = readFileSync(join(REPO, e.run_path), "utf8");
    for (const p of e.presets) {
      const words = p.label.split(/\s+/).length;
      expect(words >= 2 && words <= 4, `${e.id}/${p.id}: ${p.label}`).toBe(true);
      expect(p.counts.ERROR, `${e.id}/${p.id}`).toBe(0);
      let text = code;
      for (const ed of p.edits) {
        expect(text.split(ed.old).length - 1, `${e.id}/${p.id}: ${ed.old}`).toBe(1);
        text = text.replace(ed.old, () => ed.new);
      }
    }
  }
});

test("a plate's chips: shown statically, applied and drawn with the build's counts", async ({ browser }) => {
  const { ctx, page, errors } = await open(browser);
  // The page opens on catalog first_entry (a plate), its chips in the markup (no Python).
  const first = plate(await page.evaluate(() => JSON.parse(document.getElementById("config").textContent).hero));
  await expect(page.locator("#preset-list .preset")).toHaveCount(first.presets.length);
  await expect(page.locator(".presets")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.live)).toBeUndefined();
  await goLive(page);
  await settled(page);
  for (const p of first.presets) {
    const n = await events(page);
    await page.locator(`#preset-list [data-preset="${p.id}"]`).click();
    await page.waitForFunction((n) => window.__ev.length > n && window.__ev.at(-1).checked, n, { timeout: 60000 });
    const last = await page.evaluate(() => window.__ev.at(-1));
    expect(last.reason).toBe("preset");
    expect(last.counts).toEqual(p.counts);
    const code = await page.evaluate(() => window.Playground.text("skill"));
    for (const ed of p.edits) expect(code).toContain(ed.new);
    await expect(page.locator("#dirty")).toBeVisible();
    await page.click("#reset");
    await settled(page);
  }
  // Another "type" plate: its chips replace the first plate's.
  const other = PLATES.find((e) => e.live === "type" && e.id !== first.id && e.presets.length);
  await openPlate(page, other.id);
  await expect(page.locator("#preset-list .preset")).toHaveCount(other.presets.length);
  await expect(page.locator("#preset-list .preset").first()).toHaveText(other.presets[0].label);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('a "run" plate: a chip applies its edit and draws it, as Run does', async ({ browser }) => {
  test.setTimeout(360000);
  const e = plate("ship-tracks");
  const p = e.presets.find((x) => x.id === "positions-only") || e.presets[0];
  const { ctx, page, errors } = await open(browser);
  await goLive(page);
  await openPlate(page, e.id);
  await page.waitForTimeout(500);
  expect(await page.evaluate((id) => window.__ev.filter((x) => x.entry === id).length, e.id)).toBe(0);
  await page.locator(`#preset-list [data-preset="${p.id}"]`).click();
  await page.waitForFunction((id) => window.__ev.some((x) => x.entry === id && x.checked), e.id, { timeout: 240000 });
  const last = await page.evaluate(() => window.__ev.at(-1));
  expect(last.reason).toBe("preset");
  expect(last.counts).toEqual(p.counts);
  await expect(page.locator("#run")).not.toHaveClass(/nudge/);
  expect(errors).toEqual([]);
  await ctx.close();
});

// ------------------------------------------------------------------------- scrubbing

test("every quoted hex colour in every plate gets a swatch handle (lists and from_list too)", async ({ browser }) => {
  const { ctx, page, errors } = await open(browser);
  await page.evaluate(() => window.Playground.ready());
  for (const e of PLATES) {
    const r = await page.evaluate(async (id) => {
      await window.Playground.selectEntry(id, { autoRun: false });
      const ed = window.Playground.editor;
      const src = ed.value;
      const want = [];
      let off = 0;
      for (const line of src.split("\n")) {
        // skip comments (a "#" that does not open a quoted hex)
        const code = line.replace(/#(?![0-9a-fA-F]{3,8}["'])[^\n]*$/, "");
        for (const m of code.matchAll(/(["'])(#[0-9a-fA-F]{8}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\1/g)) want.push(off + m.index + 1);
        off += line.length + 1;
      }
      const got = new Set(ed.handles.filter((h) => h.kind === "color").map((h) => h.start));
      const spans = [...document.querySelectorAll("#hl .sc-color")];
      return {
        want: want.length,
        missed: want.filter((s) => !got.has(s)).map((s) => src.slice(s - 20, s + 8)),
        unpainted: spans.filter((sp) => !sp.style.getPropertyValue("--sw")).length,
      };
    }, e.id);
    expect(r.want, e.id).toBeGreaterThan(0);
    expect(r.missed, e.id).toEqual([]);
    expect(r.unpainted, e.id).toBe(0);
  }
  // A colour in a from_list([...]) anchor list: climate-poster's ANCHORS.
  await page.evaluate(() => window.Playground.selectEntry("climate-poster", { autoRun: false }));
  const anchor = await page.evaluate(() => {
    const ed = window.Playground.editor;
    const at = ed.value.indexOf('(-0.50, "#173f66")');
    return ed.handles.find((h) => h.start === at + 9);
  });
  expect(anchor && anchor.kind).toBe("color");
  expect(errors).toEqual([]);
  await ctx.close();
});

test('scrubbing a plate: "type" redraws and checks once, "pause" keeps no queue, "run" waits for Run', async ({ browser }) => {
  test.setTimeout(420000);
  const { ctx, page, errors } = await open(browser);
  await goLive(page);
  await settled(page);

  // "type" (climate-poster): the figure width follows the drag; one checked run at the end.
  // (It was the opening plate; the opener now sets its size through W, H, which are clamped.)
  await openPlate(page, "climate-poster");
  await page.waitForFunction(() => window.__ev.some((x) => x.entry === "climate-poster"), null, { timeout: 60000 });
  await settled(page);
  const h = await figsizeHandle(page);
  let n = await events(page);
  await scrub(page, h.start);
  await page.waitForFunction((n) => window.__ev.length > n && window.__ev.at(-1).checked, n, { timeout: 60000 });
  await settled(page);
  let ev = await page.evaluate((n) => window.__ev.slice(n), n);
  const val = await page.evaluate((s) => window.Playground.text("skill").slice(s).match(/^[\d.]+/)[0], h.start);
  expect(Number(val)).toBeGreaterThan(Number(h.text));
  expect(ev.filter((x) => x.checked).length).toBe(1);
  // the release's checked run, or the commit's typing run that replaced it in the queue
  expect(["scrub", "type"]).toContain(ev.at(-1).reason);
  await expect(page.locator("#dirty")).toBeVisible();
  await page.click("#reset");
  await settled(page);

  // "pause" (winter-sky: a fast draw of about 4 s, longer than the pause): frames while
  // dragging, never more than the drag's moves; the drawing ends with one checked run
  // (a typing run queued behind a slow frame must not turn it into an unchecked one) and
  // no stale draw after it.
  const pause = PLATES.find((e) => e.id === "winter-sky" && e.live === "pause") || PLATES.find((e) => e.live === "pause");
  await openPlate(page, pause.id);
  await page.waitForFunction((id) => window.__ev.some((x) => x.entry === id), pause.id, { timeout: 60000 });
  await settled(page);
  const hp = await figsizeHandle(page);
  n = await events(page);
  await scrub(page, hp.start, 8);
  await page.waitForFunction((n) => window.__ev.length > n && window.__ev.at(-1).checked, n, { timeout: 90000 });
  await settled(page);
  const doneAt = await events(page);
  await page.waitForTimeout(6000); // longer than the pause and a draw: a stale one would land here
  expect(await events(page)).toBe(doneAt);
  ev = await page.evaluate((n) => window.__ev.slice(n), n);
  expect(ev.length).toBeLessThanOrEqual(9);
  expect(ev.filter((x) => x.checked).length).toBe(1);
  await page.click("#reset");
  await settled(page);

  // "run" (relief-map, not drawn): a scrub keeps the edit and lights Run; nothing draws.
  await openPlate(page, "relief-map");
  const hr = await figsizeHandle(page);
  n = await events(page);
  await scrub(page, hr.start, 6);
  await page.waitForTimeout(2500);
  expect(await events(page)).toBe(n);
  await expect(page.locator("#run")).toHaveClass(/nudge/);
  await expect(page.locator("#dirty")).toBeVisible();
  expect(await page.evaluate(() => document.getElementById("run-state").dataset.state)).not.toBe("running");
  const text = await page.evaluate(() => window.Playground.text("skill"));
  expect(text).not.toBe((await page.evaluate(() => window.Playground.originals())).skill);

  // A colour: the chip at the caret, a pick (as the native picker reports it) commits once.
  await openPlate(page, "bump");
  await page.waitForFunction(() => window.__ev.some((x) => x.entry === "bump"), null, { timeout: 60000 });
  await settled(page);
  // (A scroll of the editor hides the chip, so the token is brought into view first.)
  const c = await page.evaluate(async () => {
    const ed = window.Playground.editor;
    const h = ed.handles.find((x) => x.kind === "color" && x.text.startsWith("#"));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    document.getElementById("code").scrollIntoView({ block: "center" });
    ed.reveal(h.line);
    await wait(150);
    const ta = document.getElementById("code");
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(h.start + 1, h.start + 1);
    return h;
  });
  await expect(page.locator("#scrub-chip .chip-sw")).toBeVisible();
  n = await events(page);
  await page.evaluate(() => { HTMLInputElement.prototype.showPicker = () => {}; });
  await page.click("#scrub-chip");
  await page.evaluate(() => {
    const i = document.getElementById("scrub-color");
    i.value = "#aa2255";
    i.dispatchEvent(new Event("input"));
    i.dispatchEvent(new Event("change"));
  });
  await page.waitForFunction((n) => window.__ev.length > n && window.__ev.at(-1).checked, n, { timeout: 60000 });
  const code = await page.evaluate(() => window.Playground.text("skill"));
  expect(code.slice(c.start, c.start + 7)).toBe("#aa2255");
  expect(errors).toEqual([]);
  await ctx.close();
});

// A plate's clamp (catalog plates.<slug>.clamp, the opening plate's first screen of
// constants): a drag, a Shift drag and Alt+Up/Down stop at the bounds; the way back from
// a bound starts at once; a value typed outside the bounds never jumps; an unclamped
// number on the same plate is free. Bounds are read off the text, so they hold before
// Python is live.
test("a clamped constant stops at its bounds: drag, Shift drag, the way back, Alt+Up/Down, a typed value", async ({ browser }) => {
  test.setTimeout(240000);
  const { ctx, page, errors } = await open(browser);
  await page.evaluate(() => window.Playground.ready());
  const e = plate(await page.evaluate(() => window.Playground.entry().id));
  expect(e.featured).toBe(true);
  expect(Object.keys(e.clamp).length, "the opening plate is clamped").toBeGreaterThan(0);
  const [lo, hi] = e.clamp.RAIL;
  const [hlo] = e.clamp.H;
  // The start of a number on the line that begins with `head` (the k-th literal on it).
  const at = (head, k = 0) => page.evaluate(([head, k]) => {
    const ed = window.Playground.editor;
    const ls = ed.value.indexOf(`\n${head}`) + 1;
    return ed.handles.filter((h) => h.kind === "num" && h.start > ls && h.line === ed.value.slice(0, ls).split("\n").length)[k].start;
  }, [head, k]);
  const valueAt = (start) => page.evaluate((s) => window.Playground.text("skill").slice(s).match(/^-?[\d.]+/)[0], start);
  // Press on the number, move through `xs` (px from the press), let go.
  async function drag(start, xs, { shift = false } = {}) {
    const p = await page.evaluate((start) => {
      const ed = window.Playground.editor;
      const h = ed.handles.find((x) => x.start === start);
      document.getElementById("code").scrollIntoView({ block: "center" });
      ed.reveal(h.line);
      const r = ed.spanOf(h).getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, start);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    if (shift) await page.keyboard.down("Shift");
    for (const x of xs) { await page.mouse.move(p.x + x, p.y); await page.waitForTimeout(20); }
    await page.mouse.up();
    if (shift) await page.keyboard.up("Shift");
    // The commit runs after the browser's own mouseup and ends the editor's preview.
    await page.waitForFunction(() => !window.Playground.editor.previewing);
  }
  const steps = (from, to, by = 5) => Array.from({ length: Math.abs(to - from) / by }, (_, k) => from + Math.sign(to - from) * by * (k + 1));
  const rail = await at("RAIL = ");
  await expect.poll(() => valueAt(rail)).toBe("1.20");
  // 300 px right: 60 steps of 0.01 would reach 1.80; it stops at hi.
  await drag(rail, steps(0, 300));
  await expect.poll(() => valueAt(rail).then(Number)).toBe(hi);
  // Past the bound and straight back 5 steps: 5 steps under the bound, not a dead zone.
  await drag(rail, [...steps(0, 200), ...steps(200, 175)]);
  await expect.poll(() => valueAt(rail).then(Number)).toBeCloseTo(hi - 0.05, 5);
  // 600 px left: stops at lo.
  await drag(rail, steps(0, -600));
  await expect.poll(() => valueAt(rail).then(Number)).toBe(lo);
  // Shift (10x) to the right: still hi.
  await drag(rail, steps(0, 100), { shift: true });
  await expect.poll(() => valueAt(rail).then(Number)).toBe(hi);
  // The second name of a tuple line takes its own bounds: H in "W, H = 12.0, 9.0".
  const hh = await at("W, H = ", 1);
  await drag(hh, steps(0, -300));
  await expect.poll(() => valueAt(hh).then(Number)).toBe(hlo);
  // Alt+Up at hi changes nothing; Alt+Down steps; Alt+Shift+Down floors at lo.
  const caret = (s) => page.evaluate((s) => { const ta = document.getElementById("code"); ta.focus({ preventScroll: true }); ta.setSelectionRange(s + 1, s + 1); }, s);
  await drag(rail, steps(0, 300));
  const before = await page.evaluate(() => window.Playground.text("skill"));
  await caret(rail);
  await page.keyboard.press("Alt+ArrowUp");
  expect(await page.evaluate(() => window.Playground.text("skill"))).toBe(before);
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => valueAt(rail).then(Number)).toBeCloseTo(hi - 0.01, 5);
  for (let k = 0; k < 8; k++) { await caret(rail); await page.keyboard.press("Alt+Shift+ArrowDown"); }
  await expect.poll(() => valueAt(rail).then(Number)).toBe(lo);
  // A value typed outside the bounds is kept, and a step from it never jumps to a bound:
  // the bounds widen to the value a step starts from (so from 1.99 the way up ends there).
  await page.evaluate((s) => {
    const t = window.Playground.text("skill");
    window.Playground.setText("skill", t.slice(0, s) + "2.00" + t.slice(s + 4), { run: false });
  }, rail);
  await caret(rail);
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => valueAt(rail)).toBe("1.99");
  await caret(rail);
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => valueAt(rail)).toBe("1.99");
  // An unclamped number on the same plate drags freely: `range(1, ...)` in swarm().
  const free = await at("    for i in range(");
  await drag(free, steps(0, 50));
  await expect.poll(() => valueAt(free)).toBe("11");
  expect(errors).toEqual([]);
  await ctx.close();
});

// ------------------------------------------------------------------------- proof

test("proof: the skill's proof.py ships as is, and Pillow comes with matplotlib", () => {
  expect(readFileSync(join(SHIP, "py", "proof.py"))).toEqual(readFileSync(join(REPO, "skills", "matplotlib", "scripts", "proof.py")));
  expect(Object.keys(manifest.files)).toContain("py/proof.py");
  const lock = JSON.parse(readFileSync(join(DEMO, "node_modules", "pyodide", "pyodide-lock.json"), "utf8"));
  expect(lock.packages.matplotlib.depends).toContain("pillow");
});

test("proof: a sheet of the plate on view, its numbers, Escape, focus, download, and a pattern", async ({ browser }) => {
  test.setTimeout(300000);
  const { ctx, page, errors } = await open(browser);
  const btn = page.locator("#dl-proof");
  await expect(btn).toHaveText("proof");
  // Enabled before Python (second review, item 5: it was disabled and dropped presses): a
  // press starts Python and draws first; second.spec covers that.
  await expect(btn).toBeEnabled();
  await expect(page.locator(".proof-dlg")).toHaveCount(0); // made on first use
  // One visible word more than before, still under the limit.
  const words = await page.evaluate(() => {
    const SKIP = "textarea, .hl, .gutter, pre, select, .thumb-label, .preset, script, noscript, .visually-hidden";
    const out = [];
    const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest(SKIP) || !el.checkVisibility({ visibilityProperty: true })) continue;
      for (const w of n.textContent.split(/\s+/)) if (/[A-Za-z]/.test(w)) out.push(w);
    }
    return out;
  });
  expect(words).toContain("proof");
  expect(words.length).toBeLessThan(WORD_LIMIT);

  await goLive(page);
  await expect(btn).toBeEnabled({ timeout: 60000 });
  const id = await page.evaluate(() => window.Playground.entry().id);
  await btn.click();
  const dlg = page.locator(".proof-dlg");
  await expect(dlg).toBeVisible();
  await expect(page.locator(".proof-img")).toBeVisible({ timeout: 60000 });
  const size = await page.locator(".proof-img").evaluate((im) => [im.naturalWidth, im.naturalHeight]);
  expect(size[0]).toBe(1500); // proof.py's SHEET_W
  await expect(page.locator(".proof-report")).toContainText("Saved size:");
  const nums = await page.locator(".proof-nums li").allTextContents();
  expect(nums.length).toBeGreaterThan(0);
  // A click shows it at full size, a second fits it again.
  await page.locator(".proof-scroll").click({ position: { x: 200, y: 200 } });
  await expect(page.locator(".proof-scroll")).toHaveClass(/actual/);
  await page.locator(".proof-scroll").click({ position: { x: 200, y: 200 } });
  await expect(page.locator(".proof-scroll")).not.toHaveClass(/actual/);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(".proof-bar .proof-btn", { hasText: "png" }).click()]);
  expect(dl.suggestedFilename()).toBe(`${id}-proof.png`);
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  expect(await page.evaluate(() => document.activeElement.id)).toBe("dl-proof");
  // Its styles arrived through the CSSOM, under the CSP, with no refusal.
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
  expect(await page.evaluate(() => [...document.styleSheets].some((sh) => /site\.css/.test(sh.href || "") && [...sh.cssRules].some((r) => /\.proof-dlg/.test(r.selectorText || ""))))).toBe(true);
  expect(await page.locator("style").count()).toBe(0);

  // A pattern's plain.py: the sheet of that script, with its classic-look findings.
  const pat = manifest.entries.find((e) => e.hero);
  await page.evaluate((id) => window.Playground.selectEntry(id), pat.id);
  await page.waitForFunction((id) => window.__ev.some((x) => x.entry === id && x.script === "before"), pat.id, { timeout: 60000 });
  await page.evaluate(() => window.Playground.showFile("before"));
  await settled(page);
  await btn.click();
  await expect(page.locator(".proof-img")).toBeVisible({ timeout: 60000 });
  await expect(page.locator(".proof-issues")).toContainText("STYLE");
  const [dl2] = await Promise.all([page.waitForEvent("download"), page.locator(".proof-bar .proof-btn", { hasText: "png" }).click()]);
  expect(dl2.suggestedFilename()).toBe(`${pat.id}-plain-proof.png`);
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("proof: a chart shown again from an earlier visit is drawn once more, then proofed", async ({ browser }) => {
  test.setTimeout(240000);
  const { ctx, page, errors } = await open(browser);
  await goLive(page);
  await settled(page);
  const a = await page.evaluate(() => window.Playground.entry().id);
  const b = PLATES.find((e) => e.live === "type" && e.id !== a).id;
  await openPlate(page, b);
  await page.waitForFunction((id) => window.__ev.some((x) => x.entry === id), b, { timeout: 60000 });
  await settled(page);
  await openPlate(page, a); // its live result is shown again; the worker kept only b's figure
  await expect(page.locator("#dl-proof")).toBeEnabled();
  const n = await events(page);
  await page.locator("#dl-proof").click();
  await expect(page.locator(".proof-img")).toBeVisible({ timeout: 60000 });
  expect(await page.evaluate((n) => window.__ev.slice(n).map((x) => x.entry), n)).toEqual([a]);
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
  await ctx.close();
});

// ------------------------------------------------------------------------- a long draw
// A "run" plate draws for 7 to 35 s and Python in a worker cannot be interrupted: leaving
// it (opening another chart) or pressing Run, which reads "■ 12 s" while it draws, ends it
// by a fresh worker (app.js stopDraw). The files come back from the caches.
test("a long draw stops: another chart restarts Python and draws; Run stops a draw", async ({ browser }) => {
  test.setTimeout(600000);
  const { ctx, page, errors } = await open(browser);
  const first = await page.evaluate(() => window.Playground.entry().id);
  await goLive(page);
  await settled(page);
  // The service worker controls the page once it is active (clients.claim).
  await expect.poll(() => page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return !!(r && r.active && r.active.state === "activated" && navigator.serviceWorker.controller);
  }), { timeout: 120000 }).toBe(true);
  const long = plate("phase-field");
  await openPlate(page, long.id);
  await page.click("#run");
  await expect(page.locator("#run .run-label")).toHaveText(/^■ \d+ s$/, { timeout: 60000 });
  await expect(page.locator("#run")).toHaveAccessibleName(/^Stop, ■ \d+ s$/);
  // Leave it: open the first plate from the strip. Python restarts and draws it.
  const responses = [];
  page.on("response", (r) => { if (/cdn\.jsdelivr\.net|\/fonts\/skill\//.test(r.url())) responses.push({ url: r.url(), sw: r.fromServiceWorker() }); });
  const n = await events(page);
  const t0 = Date.now();
  await page.locator(`#pg-pattern [data-group="${first}"]`).click();
  await page.waitForFunction(([id, n]) => window.__ev.slice(n).some((x) => x.entry === id && x.checked), [first, n], { timeout: 120000 });
  const restartMs = Date.now() - t0;
  await settled(page);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", /ready|ok/);
  await expect(page.locator("#run-error")).toBeHidden();
  expect(await page.evaluate(() => window.__demo.last.entry)).toBe(first);
  expect(await page.evaluate(() => window.__ev.slice(-1)[0].counts)).toEqual(plate(first).variants.skill.counts);
  // The fresh worker's Pyodide files and fonts came from the service worker's caches.
  expect(responses.length).toBeGreaterThan(5);
  expect(responses.filter((r) => !r.sw)).toEqual([]);
  // No result of the stopped draw ever lands.
  await page.waitForTimeout(2000);
  expect(await page.evaluate((id) => window.__ev.filter((x) => x.entry === id).length, long.id)).toBe(0);

  // Stop: a "run" plate that needs scipy, Run, then Run (now Stop) again.
  const rp = plate("relief-map");
  await openPlate(page, rp.id);
  await page.click("#run");
  await expect(page.locator("#run .run-label")).toHaveText(/^■ \d+ s$/, { timeout: 60000 });
  // A press in the draw's first 600 ms is the second click of a double click: no Stop.
  await page.click("#run");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.Playground.stoppable())).toBe(true);
  await expect(page.locator("#run .run-label")).toHaveText(/^■ [1-9]\d* s$/, { timeout: 60000 });
  await page.click("#run");
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "stopped", { timeout: 120000 });
  await expect(page.locator("#run .run-label")).toHaveText("▶ Run");
  await expect(page.locator("#run")).toHaveAccessibleName(/^▶ Run \d+ s$/); // Run and its expected time, no "Stop"
  await expect(page.locator("#out-img")).toHaveAttribute("src", rp.variants.skill.prerender);
  await expect(page.locator("#run-error")).toBeHidden();
  expect(await page.evaluate((id) => window.__ev.filter((x) => x.entry === id).length, rp.id)).toBe(0);
  // Run draws it (scipy again, from the cache); its proof reads the fresh worker's figure.
  await page.click("#run");
  await page.waitForFunction((id) => window.__ev.some((x) => x.entry === id && x.checked), rp.id, { timeout: 240000 });
  expect(await page.evaluate(() => window.__ev.slice(-1)[0].counts)).toEqual(rp.variants.skill.counts);
  await settled(page);
  await page.locator("#dl-proof").click();
  await expect(page.locator(".proof-img")).toBeVisible({ timeout: 120000 });
  await page.keyboard.press("Escape");
  // The first plate's proof after the restart: drawn by the restart, so no redraw.
  await openPlate(page, first);
  await settled(page);
  const m = await events(page);
  await page.locator("#dl-proof").click();
  await expect(page.locator(".proof-img")).toBeVisible({ timeout: 120000 });
  await page.keyboard.press("Escape");
  expect(await page.evaluate((m) => window.__ev.slice(m).length, m)).toBeLessThanOrEqual(1);
  console.log(`restart after leaving a long draw: ${restartMs} ms`);
  expect(errors).toEqual([]);
  await ctx.close();
});

// ------------------------------------------------------------------------- every chart
// Every plate and the first entry of every pattern group, drawn live in Chromium: no
// console error, the checker counts equal the manifest's native ones, and a picture
// that is not blank (its pixels vary).
test("every plate and every pattern group draws live, counts as native, not blank", async ({ browser }) => {
  test.setTimeout(1200000);
  const { ctx, page, errors } = await open(browser);
  await goLive(page);
  await settled(page);
  const groups = [...new Set(manifest.entries.filter((e) => e.kind !== "plate" && e.playground !== false).map((e) => e.pattern_file))];
  const firsts = groups.map((g) => manifest.entries.find((e) => e.kind !== "plate" && e.playground !== false && e.pattern_file === g));
  const rows = [];
  for (const e of [...PLATES, ...firsts]) {
    await page.evaluate((id) => window.Playground.selectEntry(id, { autoRun: false }), e.id);
    const r = await page.evaluate(async () => {
      const t0 = performance.now();
      const res = await window.Playground.run({ script: "skill", reason: "run" });
      const img = document.getElementById("out-img");
      await img.decode().catch(() => {});
      const c = document.createElement("canvas");
      c.width = 64; c.height = 64;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, 64, 64);
      const d = g.getImageData(0, 0, 64, 64).data;
      let s = 0, s2 = 0;
      for (let k = 0; k < d.length; k += 4) { const y = 0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2]; s += y; s2 += y * y; }
      const n = d.length / 4;
      return { ok: !!res.ok, error: res.error && res.error.message, counts: res.result && res.result.counts,
        blob: img.src.startsWith("blob:"), sd: Math.sqrt(s2 / n - (s / n) ** 2), ms: Math.round(performance.now() - t0) };
    });
    rows.push({ id: e.id, ...r });
    expect(r.ok, `${e.id}: ${r.error}`).toBe(true);
    expect(r.counts, e.id).toEqual(e.variants.skill.counts);
    expect(r.blob, e.id).toBe(true);
    expect(r.sd, e.id).toBeGreaterThan(4);
  }
  console.log(rows.map((r) => `${r.id} ${r.ms} ms sd ${r.sd.toFixed(1)}`).join("\n"));
  expect(rows.length).toBe(PLATES.length + groups.length);
  expect(errors).toEqual([]);
  await ctx.close();
});

// ------------------------------------------------------------------------- crossings
test("proof after a preset, and the proof and full-size dialogs never open together", async ({ browser }) => {
  test.setTimeout(300000);
  const { ctx, page, errors } = await open(browser);
  await goLive(page);
  await settled(page);
  const first = plate(await page.evaluate(() => window.Playground.entry().id));
  const p = first.presets[0];
  const n = await events(page);
  await page.locator(`#preset-list [data-preset="${p.id}"]`).click();
  await page.waitForFunction((n) => window.__ev.length > n && window.__ev.at(-1).checked, n, { timeout: 60000 });
  await settled(page);
  const m = await events(page);
  await page.locator("#dl-proof").click();
  await expect(page.locator(".proof-img")).toBeVisible({ timeout: 120000 });
  expect(await page.evaluate((m) => window.__ev.length - m, m)).toBe(0); // the preset's own figure, not a redraw
  // The proof dialog is open: the full-size view does not open over it, even when asked.
  await page.locator(".full-open").dispatchEvent("click");
  await page.locator("#out-img").dispatchEvent("click");
  await expect(page.locator(".pg-full")).not.toHaveAttribute("open", "");
  await page.keyboard.press("Escape");
  await expect(page.locator(".proof-dlg")).toBeHidden();
  // And the other way round.
  await page.locator(".full-open").click();
  await expect(page.locator(".pg-full")).toHaveAttribute("open", "");
  await page.locator("#dl-proof").dispatchEvent("click");
  await page.waitForTimeout(500);
  expect(await page.locator(".proof-dlg[open]").count()).toBe(0);
  // The full-size view shows the live PNG at its own pixels when zoomed.
  const live = await page.evaluate(() => ({ src: document.getElementById("out-img").src, w: window.__demo.last.size_px[0] }));
  const full = page.locator(".pg-full .full-img");
  expect(await full.getAttribute("src")).toBe(live.src);
  await full.evaluate((im) => im.decode());
  expect(await full.evaluate((im) => im.naturalWidth)).toBe(live.w);
  await page.locator(".pg-full .full-zoom").click();
  await expect.poll(() => full.evaluate((im) => Math.round(im.getBoundingClientRect().width))).toBe(live.w);
  await page.keyboard.press("Escape");
  await expect(page.locator(".pg-full")).not.toHaveAttribute("open", "");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("links to plates: an edited plate with a preset, and a run plate, open on Atlas; Run draws them", async ({ browser }) => {
  test.setTimeout(480000);
  const ctx = await browser.newContext(DESKTOP);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  await ctx.route(/cdn\.jsdelivr\.net/, () => {}); // no Python on the copying side
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  const links = {};
  for (const [id, how] of [["spotlight-stack", "preset"], ["ship-tracks", "edit"]]) {
    const e = plate(id);
    await page.locator('.shelf input[value="everyday"]').check({ force: true }); // the link must bring Atlas back
    await expect.poll(() => page.evaluate(() => window.Playground.entry().kind || "pattern")).toBe("pattern");
    await openPlate(page, id);
    const code = await page.evaluate(([id, how, edits]) => {
      let t = window.Playground.text("skill");
      if (how === "preset") for (const ed of edits) t = t.replace(ed.old, () => ed.new);
      t = t.replace(/\n/, "\n# from a link\n");
      window.Playground.setText("skill", t, { mark: true });
      return t;
    }, [id, how, e.presets[0].edits]);
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await page.locator(".share-link").click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/#mpl=1\./);
    links[id] = { url: await page.evaluate(() => navigator.clipboard.readText()), code, e };
  }
  await ctx.close();
  for (const { url, code, e } of Object.values(links)) {
    const c2 = await browser.newContext(DESKTOP);
    const p2 = await c2.newPage();
    const errs = watch(p2);
    await p2.goto(url);
    await expect(p2.locator("html")).toHaveAttribute("data-link", "edited");
    await expect(p2.locator("#playground")).toHaveAttribute("data-shelf", "atlas");
    await expect(p2.locator(`#pg-pattern [data-group="${e.id}"]`)).toHaveAttribute("aria-pressed", "true");
    expect(await p2.inputValue("#code")).toBe(code);
    await expect(p2.locator("#run")).toHaveClass(/nudge/);
    await p2.locator("#run").click();
    await p2.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id, e.id, { timeout: LIVE_MS + 240000 });
    expect(await p2.evaluate(() => window.Playground.text("skill"))).toBe(code);
    if (e.id === "spotlight-stack") expect(await p2.evaluate(() => window.__demo.last.counts)).toEqual(e.presets[0].counts);
    expect(errs).toEqual([]);
    await c2.close();
  }
  expect(errors).toEqual([]);
});

test("session keep on plates with a 250 KB data tab; your own data dropped on Atlas moves to Everyday", async ({ browser }) => {
  test.setTimeout(240000);
  const ctx = await browser.newContext(DESKTOP);
  await ctx.route(/cdn\.jsdelivr\.net/, () => {});
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  const big = PLATES.filter((e) => e.data_tab === "edit").sort((a, b) => b.data_files[0].bytes - a.data_files[0].bytes)[0];
  await openPlate(page, big.id);
  await page.locator("#tab-data").click();
  await expect.poll(() => page.evaluate(() => (window.Playground.text("data") || "").length)).toBeGreaterThan(100000);
  const edited = await page.evaluate(() => {
    const t = window.Playground.text("data") + "\n";
    window.Playground.setText("data", t, { mark: true });
    return t;
  });
  const code = await page.evaluate(() => {
    const t = window.Playground.text("skill").replace(/\n/, "\n# kept\n");
    window.Playground.setText("skill", t, { mark: true });
    return t;
  });
  await page.waitForTimeout(500);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(big.id);
  await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "atlas");
  expect(await page.inputValue("#code")).toBe(code);
  expect(await page.evaluate(() => window.Playground.text("data"))).toBe(edited);
  console.log(`kept ${big.id}: ${edited.length} characters of data`);
  await page.locator("#reset").click();
  expect(await page.evaluate((id) => sessionStorage.getItem(`mpl-demo:edits:${id}`), big.id)).toBeNull();
  await page.reload();
  await openPlate(page, big.id);
  expect(await page.inputValue("#code")).toBe(readFileSync(join(SHIP, big.variants.skill.script), "utf8"));
  expect(await page.evaluate(async () => (await window.Playground.originals()).data === null || window.Playground.text("data") === (await window.Playground.originals()).data)).toBe(true);

  // Your own CSV while a plate is open: plates cannot draw it, so the page moves to a
  // pattern on Everyday. The plates stay bright (not a dead end): back on the Atlas the
  // plate opens on its own data and says so ("sample data" after its name).
  await page.evaluate(() => window.OwnData.useText("fruit,kg\napple,3\nbanana,5\ncherry,1.5\n", "tiny.csv"));
  await expect(page.locator("html")).toHaveAttribute("data-owndata", /.*/);
  await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "everyday");
  expect(await page.evaluate(() => window.Playground.entry().kind)).toBeUndefined();
  expect(await page.locator(`#pg-pattern [data-group="${big.id}"]`).getAttribute("class")).not.toContain("od-off");
  await expect(page.locator('#pg-pattern .thumb[data-shelf="atlas"].od-off')).toHaveCount(0);
  await page.locator('.shelf input[value="atlas"]').check({ force: true });
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(big.id);
  await expect(page.locator(".od-sample")).toBeVisible();
  await expect.poll(() => page.inputValue("#code")).toBe(readFileSync(join(SHIP, big.variants.skill.script), "utf8"));
  expect(errors).toEqual([]);
  await ctx.close();
});

test("reduced motion: no cross-fade, no shelf glow; keyboard alone reaches shelves, strip, editor, Run, proof, full size", async ({ browser }) => {
  test.setTimeout(300000);
  const ctx = await browser.newContext({ ...DESKTOP, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  // Tab, as a keyboard user does; in the editor Tab indents, so Escape first leaves it.
  const tabTo = async (pred, max = 60) => {
    for (let k = 0; k < max; k++) {
      if (await page.evaluate(() => document.activeElement.id === "code")) await page.keyboard.press("Escape");
      await page.keyboard.press("Tab");
      if (await page.evaluate(pred)) return true;
    }
    throw new Error(`Tab never reached ${pred}`);
  };
  // Shelves: a radio group; arrows switch them.
  await tabTo(() => document.activeElement.name === "shelf");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "everyday");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "atlas");
  // The strip: one tab stop; an arrow opens the next plate.
  await tabTo(() => !!document.activeElement.closest("#pg-pattern"));
  const before = await page.evaluate(() => window.Playground.entry().id);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).not.toBe(before);
  // The editor, then Escape and Tab out of it to Run.
  await tabTo(() => document.activeElement.id === "code");
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\n# typed\n");
  await page.keyboard.press("Escape");
  await tabTo(() => document.activeElement.id === "run");
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_MS });
  await settled(page);
  expect(await page.locator(".shelf-opt.moved").count()).toBe(0);
  // A live redraw under reduced motion: a plain swap, the ghost never shows.
  const ghostShown = page.evaluate(() => new Promise((res) => {
    const g = document.querySelector("#out .ghost");
    const mo = new MutationObserver(() => { if (!g.hidden) { mo.disconnect(); res(true); } });
    mo.observe(g, { attributes: true });
    setTimeout(() => { mo.disconnect(); res(false); }, 8000);
  }));
  await page.locator("#run").focus();
  await page.keyboard.press("Enter");
  expect(await ghostShown).toBe(false);
  await settled(page);
  // Proof, then the full-size view, by keyboard.
  await tabTo(() => document.activeElement.id === "dl-proof");
  await page.keyboard.press("Enter");
  await expect(page.locator(".proof-img")).toBeVisible({ timeout: 120000 });
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.activeElement.id)).toBe("dl-proof");
  await page.keyboard.press("Shift+Tab");
  for (let k = 0; k < 12 && !(await page.evaluate(() => document.activeElement.classList.contains("full-open"))); k++) await page.keyboard.press("Shift+Tab");
  expect(await page.evaluate(() => document.activeElement.classList.contains("full-open"))).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.locator(".pg-full")).toHaveAttribute("open", "");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.activeElement.classList.contains("full-open"))).toBe(true);
  expect(errors).toEqual([]);
  await ctx.close();
});

// ------------------------------------------------------------------------- every state
// axe-core (no serious or critical violation) and the visible words in <main> (under
// WORD_LIMIT, 100, and under 75 without the use_when caption, the one thing it rose for)
// in each state of the bench, at 1440 and at 390: Atlas, Everyday, the mapper of your
// CSV, a "run" plate drawing, the full-size view and the proof sheet open.
// A modal dialog covers the page and makes it inert, so with one open the count is the
// dialog's own words, without what it quotes from the skill (the proof's list of the
// figure's numbers and the checker's messages, as the page skips code); the page's words
// behind it are recorded too ("behind"), not held to the limit.
const WORDS_SKIP = "textarea, .hl, .gutter, pre, select, .thumb-label, .preset, script, noscript, .visually-hidden, .proof-nums, .proof-issues";
const wordsIn = (page) => page.evaluate((SKIP) => {
  // A word counts when it is drawn: in a box that clips its overflow (the use caption's
  // one line with an ellipsis, two on a phone) only the words inside the box count.
  const clipped = (el) => { const c = getComputedStyle(el); return c.overflow === "hidden" || c.webkitLineClamp !== "none" && c.webkitLineClamp !== ""; };
  const count = (root, skipDialogs) => {
    let n = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const el = t.parentElement;
      if (!el || el.closest(SKIP) || (skipDialogs && el.closest("dialog")) || !el.checkVisibility({ visibilityProperty: true })) continue;
      const box = clipped(el) ? el.getBoundingClientRect() : null;
      const re = /\S+/g;
      for (let m = re.exec(t.textContent); m; m = re.exec(t.textContent)) {
        if (!/[A-Za-z]/.test(m[0])) continue;
        if (box) {
          const r = document.createRange();
          r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length);
          const w = r.getBoundingClientRect();
          if (w.right > box.right + 1 || w.bottom > box.bottom + 1) continue;
        }
        n++;
      }
    }
    return n;
  };
  const main = document.querySelector("main");
  const dlg = main.querySelector("dialog[open]");
  const use = main.querySelector(".pg-use");
  const caption = use ? count(use, false) : 0;
  return dlg ? { words: count(dlg, false), behind: count(main, true), caption: 0 } : { words: count(main, false), caption };
}, WORDS_SKIP);
const axeSerious = async (page) => {
  const require = createRequire(import.meta.url);
  if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const res = await page.evaluate(async () => await window.axe.run(document, { resultTypes: ["violations"] }));
  return res.violations.filter((v) => ["serious", "critical"].includes(v.impact))
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`);
};
for (const [w, opts] of [["1440", DESKTOP], ["390", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  test(`every state at ${w}: axe and visible words`, async ({ browser }) => {
    test.setTimeout(600000);
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = watch(page);
    const table = {};
    const look = async (state) => {
      const { words, behind, caption } = await wordsIn(page);
      const axe = await axeSerious(page);
      table[state] = { words, caption, behind, axe: axe.length };
      expect(axe, `${w} ${state}`).toEqual([]);
      expect(words, `${w} ${state}`).toBeLessThan(WORD_LIMIT);
      // The resting states stay under the old limit without the caption; an error adds its
      // one line twice (run line and panel) and is held to WORD_LIMIT only.
      if (state !== "error") expect(words - caption, `${w} ${state} without the caption`).toBeLessThan(75);
    };
    await page.goto(PATH);
    await look("atlas");
    await page.locator('.shelf input[value="everyday"]').check({ force: true });
    await expect.poll(() => page.evaluate(() => window.Playground.entry().kind || "pattern")).toBe("pattern");
    await expect(page.locator(".pg-use")).toBeHidden(); // the entry's chrome has caught up
    await look("everyday");
    await page.evaluate(() => window.OwnData.useText("fruit,kg\napple,3\nbanana,5\ncherry,1.5\n", "tiny.csv"));
    await expect(page.locator("#od-map")).toBeVisible();
    await look("mapper");
    await page.goto(PATH);
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await page.locator("#run").click();
    await page.waitForFunction(() => document.documentElement.dataset.live === "1", null, { timeout: LIVE_MS });
    await settled(page);
    await page.evaluate((id) => window.Playground.selectEntry(id), "relief-map");
    await page.locator("#run").click();
    await expect(page.locator("#run .run-label")).toHaveText(/^■ \d+ s$/, { timeout: 60000 });
    await look("run plate drawing");
    await page.waitForFunction(() => window.__demo.last && window.__demo.last.entry === "relief-map", null, { timeout: 240000 });
    await settled(page);
    await page.locator(".full-open").click();
    await expect(page.locator(".pg-full")).toHaveAttribute("open", "");
    await look("full size");
    await page.keyboard.press("Escape");
    await page.locator("#dl-proof").click();
    await expect(page.locator(".proof-img")).toBeVisible({ timeout: 120000 });
    await look("proof");
    await page.keyboard.press("Escape");
    // An error: a plate's own claim check fails (the error on the panel, the run line, the
    // traceback under the row; the badge blank).
    await page.evaluate((id) => window.Playground.selectEntry(id), "climate-poster");
    await settled(page);
    await page.evaluate(() => window.Playground.setText("skill", window.Playground.text("skill").replace("FIRST = 2015", "FIRST = 2030")));
    await page.locator("#run").click();
    await expect(page.locator("#run-state")).toHaveAttribute("data-state", "error", { timeout: 60000 });
    await expect(page.locator("#out-msg")).toBeVisible();
    await expect(page.locator("#out-msg")).toHaveText("Claim check: the title is no longer true.");
    await expect(page.locator("#run-state")).toHaveText(/^The plate checks its claims: the title is no longer true \(line \d+\)\.$/);
    await expect(page.locator("#check-count")).toHaveText("");
    await look("error");
    console.log(`states at ${w}:`, JSON.stringify(table));
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
