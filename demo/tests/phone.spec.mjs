// G5 for the second review's layout findings (items 4, 9, 10a, 10b): one screen on a phone
// after a cold chip tap, the data tab's short name, the use caption's lines, the panel's
// ground at a gradient figure's edge, and the quiet line for a picture not saved offline.
//   cd demo && DEMO_PORT=8821 npx playwright test phone.spec.mjs
import { blogRoot } from "./blog-root.mjs";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.DEMO_OUT || join(DEMO, "dist");
const SHIP = join(OUT, "matplotlib-demo");
const PATH = "/matplotlib-demo/";
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const LIVE_MS = 180000;
const manifest = JSON.parse(readFileSync(join(SHIP, "manifest.json"), "utf8"));
const first = manifest.entries.find((e) => e.featured);
const rec = (id) => manifest.entries.find((e) => e.id === id);
const plates = manifest.entries.filter((e) => e.kind === "plate");

test.describe.configure({ mode: "default" });

function watch(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !blogRoot(m)) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
const live = (page) => expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_MS });
const settled = (page) => page.waitForFunction(() => /^(ok|error|ready|restarted|stopped|held)$/.test(document.querySelector("#run-state").dataset.state || ""), null, { timeout: LIVE_MS });
// Whole in the window, under the sticky header.
const inView = (page, sel) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  const r = el.getBoundingClientRect(), head = document.querySelector(".site-header");
  const top = head ? head.getBoundingClientRect().bottom : 0;
  return el.getClientRects().length > 0 && r.top >= top - 1 && r.bottom <= window.innerHeight + 1;
}, sel);

test("item 4: a cold chip tap on a phone shows the chart, the lit chip, its hint and the progress in one screen", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  // Python's files never arrive, so the page stays in "loading" for the look.
  await ctx.route(/cdn\.jsdelivr\.net/, () => {});
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await page.evaluate(() => window.Playground.ready());
  expect(first.presets.length).toBeGreaterThan(0);
  const rowGap = await page.evaluate(() => document.querySelector(".out-row").getBoundingClientRect().top - document.querySelector(".pg-matte").getBoundingClientRect().bottom);
  const chip = page.locator(".preset").first();
  await chip.tap();
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "loading", { timeout: 15000 });
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  // The hint stands under the chips (the run line holds it back while Python loads): one
  // copy, hidden from the accessibility tree (the chip's title carries it).
  const note = page.locator(".chip-note");
  await expect(note).toBeVisible();
  await expect(note).toHaveText(first.presets[0].hint);
  await expect(note).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#run-state")).toHaveText(/^Loading Python( · |$)/);
  // Beside the hint the caption steps back to one line in the room it had (the words stay
  // under the page's limit; the row under it does not move).
  await expect(page.locator(".pg-use")).toHaveClass(/\buse-short\b/);
  expect(await page.locator(".pg-use").evaluate((u) => u.getBoundingClientRect().height <= 1.5 * parseFloat(getComputedStyle(u).lineHeight))).toBe(true);
  expect(await page.evaluate(() => document.querySelector(".out-row").getBoundingClientRect().top - document.querySelector(".pg-matte").getBoundingClientRect().bottom)).toBeCloseTo(rowGap, 0);
  expect(await page.locator("#run-state").evaluate((el) => el.classList.contains("hint"))).toBe(false);
  // The panel's foot bar shows Run's loading progress.
  await expect(page.locator("#out")).toHaveClass(/\bpy-loading\b/);
  await expect.poll(() => page.evaluate(() => Number(getComputedStyle(document.querySelector(".draw-bar")).opacity))).toBeGreaterThan(0.9);
  // One screen: the whole chart, the lit chip, the hint and the run line.
  await expect.poll(async () => [await inView(page, ".pg-matte"), await inView(page, '.preset[aria-pressed="true"]'), await inView(page, ".chip-note"), await inView(page, "#run-state")], { timeout: 5000 }).toEqual([true, true, true, true]);
  await page.screenshot({ path: join(DEMO, ".cache", "phone-chip-cold-390.png") });
  // Wide, there is no second copy: the note is a phone's.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(note).toBeHidden();
  expect(errors.filter((e) => !/Failed to load|ERR_/.test(e))).toEqual([]);
  await ctx.close();
});

test("item 4: on a phone a portrait plate's panel is capped, and a chip (live) brings chart, chips and the hint into one screen", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.evaluate(() => window.Playground.ready());
  const tall = plates.filter((e) => e.presets && e.presets.length && e.png.size_px[1] > e.png.size_px[0] * 1.3).map((e) => e.id);
  expect(tall).toContain("spark-table");
  await page.evaluate(() => window.Playground.selectEntry("spark-table", { autoRun: false }));
  await expect(page.locator(".pg-use")).toHaveText(`Use when: ${rec("spark-table").use_when}`);
  const h = await page.locator(".pg-matte").evaluate((m) => m.getBoundingClientRect().height);
  expect(h).toBeLessThanOrEqual(844 * 0.42 + 1);
  // The picture is contained in the capped box, not cut.
  expect(await page.locator("#out-img").evaluate((i) => getComputedStyle(i).objectFit)).toBe("contain");
  await page.locator("#run").tap();
  await live(page);
  await settled(page);
  await page.evaluate(() => document.querySelector(".pg-code").scrollIntoView({ block: "start" }));
  const chip = page.locator(".preset").first();
  await chip.scrollIntoViewIfNeeded();
  await chip.tap();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await settled(page);
  // Live, the run line is the hint and the note is gone (never two copies).
  await expect(page.locator("#run-state")).toHaveClass(/\bhint\b/);
  await expect(page.locator(".chip-note")).toBeHidden();
  await expect.poll(async () => [await inView(page, ".pg-matte"), await inView(page, '.preset[aria-pressed="true"]'), await inView(page, "#run-state")], { timeout: 5000 }).toEqual([true, true, true]);
  await ctx.close();
});

test("item 9 (words): wide, a chip's hint in the run line hides the use caption in its room; undoing the chip brings it back", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.locator("#run").click();
  await live(page);
  await settled(page);
  const use = page.locator(".pg-use");
  const gap = () => page.evaluate(() => Math.round(document.querySelector(".out-row").getBoundingClientRect().top - document.querySelector(".pg-matte").getBoundingClientRect().bottom));
  const g0 = await gap();
  await expect(use).toBeVisible();
  const chip = page.locator(".preset").first();
  await chip.click();
  await expect(page.locator("#run-state")).toHaveClass(/\bhint\b/, { timeout: 60000 });
  await expect(use).toBeHidden(); // visibility: hidden: the caption's words are not on view
  expect(await gap()).toBe(g0);
  await chip.click(); // the lit chip undoes
  await expect(page.locator("#run-state")).not.toHaveClass(/\bhint\b/, { timeout: 60000 });
  await expect(use).toBeVisible();
  await expect(use).not.toHaveClass(/\buse-short\b/);
  expect(await gap()).toBe(g0);
  await ctx.close();
});

test("item 9: the data tab reads 'data' on a phone with the whole file name as its name and title; the use caption takes two lines at 1440, three on a phone", async ({ browser }) => {
  const withData = plates.find((e) => e.data_tab === "edit");
  const fname = (e) => e.data_as.split("/").pop();
  for (const [w, opts] of [["390", PHONE], ["1440", DESKTOP]]) {
    const ctx = await browser.newContext(opts);
    await ctx.route(/cdn\.jsdelivr\.net/, () => {});
    const page = await ctx.newPage();
    await page.goto(PATH);
    // The first paint (the build's markup) and after a change of chart (app.js).
    for (const e of [first, withData]) {
      if (e !== first) await page.evaluate((id) => window.Playground.selectEntry(id, { autoRun: false }), e.id);
      const tab = page.locator("#tab-data");
      await expect(tab).toHaveAttribute("title", fname(e));
      await expect(tab).toHaveAttribute("aria-label", fname(e));
      await expect(tab).toHaveText(fname(e));
      await expect(tab).toHaveAccessibleName(fname(e));
      const after = await tab.evaluate((t) => getComputedStyle(t, "::after").content);
      expect(after, `${w} ${e.id}`).toBe(w === "390" ? '"data"' : "none");
      // The file tabs, Reset and Run share the strip without scrolling.
      expect(await page.locator(".pg-strip .tabs").evaluate((t) => t.scrollWidth <= t.clientWidth + 1)).toBe(true);
    }
    // The caption: at 1440 two lines in a box two lines tall on every plate, so the row
    // under it stands at one distance from the panel; a phone, up to three lines.
    const lh = await page.locator(".pg-use").evaluate((u) => parseFloat(getComputedStyle(u).lineHeight));
    const gaps = new Set();
    for (const e of plates) {
      await page.evaluate((id) => window.Playground.selectEntry(id, { autoRun: false }), e.id);
      await expect(page.locator(".pg-use")).toHaveText(`Use when: ${e.use_when}`);
      const m = await page.evaluate(() => {
        const u = document.querySelector(".pg-use"), row = document.querySelector(".out-row"), mt = document.querySelector(".pg-matte");
        const r = document.createRange(); r.selectNodeContents(u);
        const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
        return { h: u.getBoundingClientRect().height, full: u.scrollHeight <= u.clientHeight + 1, lines, gap: Math.round(row.getBoundingClientRect().top - mt.getBoundingClientRect().bottom) };
      });
      const cap = w === "390" ? 3 : 2;
      expect(m.h, `${w} ${e.id}`).toBeLessThanOrEqual(cap * lh + 1);
      if (w === "1440") { expect(m.h).toBeGreaterThanOrEqual(2 * lh - 1); gaps.add(m.gap); }
      // A sentence that fits in its lines shows whole (no ellipsis).
      if (m.lines <= cap) expect(m.full, `${w} ${e.id}`).toBe(true);
    }
    if (w === "1440") expect([...gaps]).toHaveLength(1);
    // The opener's caption shows whole at 1440 (it once ended in an ellipsis).
    if (w === "1440") {
      await page.evaluate((id) => window.Playground.selectEntry(id, { autoRun: false }), first.id);
      expect(await page.locator(".pg-use").evaluate((u) => u.scrollHeight <= u.clientHeight + 1)).toBe(true);
    }
    await ctx.close();
  }
});

test("item 10a: the panel's ground meets a figure with a gradient ground without a seam, at 1440 and on a phone", async ({ browser }) => {
  const grad = plates.filter((e) => e.ground && e.ground[0] !== e.ground[1]).map((e) => e.id);
  expect(grad).toContain("cycle-plot");
  for (const opts of [{ ...DESKTOP, deviceScaleFactor: 2 }, PHONE]) {
    const ctx = await browser.newContext(opts);
    await ctx.route(/cdn\.jsdelivr\.net/, () => {});
    const page = await ctx.newPage();
    await page.goto(PATH);
    const scratch = await ctx.newPage(); // about:blank: no CSP, to read the pixels
    for (const id of [...grad, first.id, "winter-sky"]) {
      await page.evaluate((id) => window.Playground.selectEntry(id, { autoRun: false }), id);
      await page.waitForFunction((src) => { const i = document.querySelector("#out-img"); return i.getAttribute("src") === src && i.complete && i.naturalWidth > 0; }, rec(id).variants.skill.prerender);
      await page.locator(".pg-matte").scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      const box = await page.locator(".pg-matte").boundingBox();
      // Where the picture's top and bottom edges sit in the panel (atlas.js --gt, --gb).
      const at = await page.locator(".pg-matte").evaluate((m) => ["--gt", "--gb"].map((v) => parseFloat(m.style.getPropertyValue(v)) / 100));
      const png = await page.screenshot({ clip: box });
      // The largest step between neighbouring rows of pixels within 4 px of either edge,
      // near the panel's left side (the ground there, not the figure's marks).
      const step = await scratch.evaluate(async ([b64, at]) => {
        const im = new Image(); im.src = `data:image/png;base64,${b64}`; await im.decode();
        const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
        const g = c.getContext("2d"); g.drawImage(im, 0, 0);
        const x = Math.max(2, Math.round(c.width * 0.006)), d = g.getImageData(x, 0, 1, c.height).data;
        let worst = 0;
        for (const e of at) {
          const y0 = Math.round(e * c.height);
          if (y0 < 3 || y0 > c.height - 4) continue; // no band at that edge
          for (let y = y0 - 8; y < y0 + 8; y++) for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(d[y * 4 + k] - d[(y + 1) * 4 + k]));
        }
        return worst;
      }, [png.toString("base64"), at]);
      expect(step, `${opts.viewport.width} ${id}`).toBeLessThanOrEqual(4); // the flat-to-end gradient stepped 6 to 9 here
    }
    await ctx.close();
  }
});

test("item 10b: offline, a plate never opened online says so in the panel instead of an empty picture", async ({ browser }) => {
  test.setTimeout(400000);
  const never = plates.find((e) => e.id === "quake-globe");
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.locator("#run").tap();
  await live(page);
  await settled(page);
  await expect.poll(() => page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return !!(r && r.active && r.active.state === "activated" && navigator.serviceWorker.controller);
  }), { timeout: 120000 }).toBe(true);
  // The plate's code is fetched once online, so offline it opens and only its picture is
  // missing (a plate whose code is not on the device either stops at "Could not load the
  // code", app.js).
  await page.evaluate(async (u) => { await (await fetch(u)).text(); }, never.variants.skill.script);
  const gone = page.locator(".out-gone");
  await expect(gone).toBeHidden();
  await ctx.setOffline(true);
  await page.evaluate((id) => window.Playground.selectEntry(id), never.id);
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(never.id);
  await expect(page.locator("#out")).toHaveClass(/\bmissing\b/, { timeout: 30000 });
  await expect(gone).toBeVisible();
  await expect(gone).toHaveText("Not saved for offline.");
  await expect(page.locator("#out-img")).toHaveAttribute("src", never.variants.skill.prerender);
  await page.locator(".pg-matte").scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(DEMO, ".cache", "phone-offline-390.png") });
  // Back online, a picture that loads takes the line away.
  await ctx.setOffline(false);
  await page.evaluate((id) => window.Playground.selectEntry(id, { autoRun: false }), first.id);
  await expect(page.locator("#out")).not.toHaveClass(/\bmissing\b/, { timeout: 30000 });
  await expect(gone).toBeHidden();
  await ctx.close();
});
