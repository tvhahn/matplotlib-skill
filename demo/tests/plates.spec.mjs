// Atlas plates in a real browser with real Pyodide: their "Try" chips (catalog
// plates.<slug>.presets), scrubbing their numbers and colours under each live policy, and
// the proof control (proof.js: the skill's proof.py run on the figure on view).
//   cd demo && DEMO_PORT=8846 npx playwright test plates.spec.mjs   (DEMO_OUT=<build dir> for another build)
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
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
const WORD_LIMIT = 75;

function watch(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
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

  // "type" (climate-poster, open): the figure width follows the drag; one checked run at the end.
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
  await expect(btn).toBeDisabled(); // no live draw yet, like the png download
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
