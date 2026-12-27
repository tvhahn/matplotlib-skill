// G5 for the pre-publish sweep (docs/specs/2026-12-22-playground-v3/README.md,
// "Pre-publish sweep"): the phone code strip (1), Boundary off the strip (5), notes and
// warnings on the badge (6), a blocked CDN (7), the load line and Run's counter (8), a
// dimmed picture's reason (9), stale states after Stop, Reset and a fixed error (10), the
// Everyday opener (13), a mouse pan in the full view (14), 16 px fields on touch screens
// (15), the strip and the traceback as tab stops (17), the blog's header, menu and footer
// (21, 22). The captions (2) are phone.spec and review.spec, the own-CSV cases (11)
// owndata.spec, the head and the blog's rules (20, 23) static_checks.py, the other engines
// (14 to 18) crossbrowser.spec.
//   cd demo && DEMO_PORT=8880 npx playwright test sweep.spec.mjs
import { blogRoot } from "./blog-root.mjs";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.DEMO_OUT || join(DEMO, "dist");
const SHIP = join(OUT, "matplotlib-demo");
const PATH = "/matplotlib-demo/";
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const SMALL = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const LIVE_MS = 180000;
const manifest = JSON.parse(readFileSync(join(SHIP, "manifest.json"), "utf8"));
const first = manifest.entries.find((e) => e.featured);
const opener = manifest.entries.find((e) => e.hero); // the Everyday shelf's first chart
const noted = manifest.entries.find((e) => e.kind === "plate" && e.live === "type" && e.variants.skill.counts.WARN
  && !e.variants.skill.counts.ERROR && !e.variants.skill.counts.STYLE);
const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const linkTo = (state) => `${PATH}#mpl=1.${b64url(deflateRawSync(Buffer.from(JSON.stringify(state))))}`;

function watch(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !blogRoot(m)) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
const live = (page) => expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_MS });
const settled = (page) => page.waitForFunction(() => /^(ok|error|ready|restarted|stopped|held)$/.test(document.querySelector("#run-state").dataset.state || ""), null, { timeout: LIVE_MS });
const goLive = async (page) => { await page.locator("#run").click(); await live(page); await settled(page); };
const state = (page) => page.evaluate(() => document.querySelector("#run-state").dataset.state);
const everyday = (page) => page.locator('.shelf label:has(input[value="everyday"])').click();
// Inside the viewport, whole.
const inView = (page, sel) => page.evaluate((sel) => {
  const r = document.querySelector(sel).getBoundingClientRect();
  return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1;
}, sel);

test.describe.configure({ mode: "default" });

// ------------------------------------------------------------------ 1. the phone strip
for (const [w, opts] of [["360", SMALL], ["390", PHONE]]) {
  test(`item 1: the code strip at ${w}: no overlap, every tab whole and tappable (two and three tabs)`, async ({ browser }) => {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.goto(PATH);
    await page.waitForFunction(() => !!window.Playground);
    const strip = () => page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
      const tabs = [...document.querySelectorAll(".pg-strip .tab")].filter((t) => !t.hidden);
      const others = ["#od-pick", "#dirty", "#reset", "#run"].map((s) => document.querySelector(s)).filter((el) => el && el.getClientRects().length);
      const holder = document.querySelector(".pg-strip .tabs");
      const hb = box(holder);
      const overlap = [];
      for (const t of tabs) for (const o of others) {
        const a = box(t), b = box(o);
        if (a.r > hb.r + 0.5) continue; // scrolled out of the tabs' box: not drawn there
        if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5) overlap.push(`${t.id} x ${o.id}`);
      }
      const whole = tabs.every((t) => { const a = box(t); return a.l >= hb.l - 0.5 && a.r <= hb.r + 0.5; });
      const tappable = tabs.every((t) => { const a = box(t); const hit = document.elementFromPoint((a.l + a.r) / 2, (a.t + a.b) / 2); return hit && t.contains(hit); });
      const stripBox = box(document.querySelector(".pg-strip"));
      const inside = others.every((o) => { const b = box(o); return b.l >= stripBox.l - 0.5 && b.r <= stripBox.r + 0.5; });
      return { n: tabs.length, overlap, whole, tappable, inside };
    });
    // Two tabs: the opening plate (its code and its data).
    await page.locator(".pg-code").scrollIntoViewIfNeeded();
    let s = await strip();
    expect(s.n).toBe(2);
    expect(s).toEqual({ n: 2, overlap: [], whole: true, tappable: true, inside: true });
    // Three tabs and "+ csv": the Everyday opener, edited (the dot shows).
    await everyday(page);
    await page.waitForFunction(() => !document.getElementById("tab-before").hidden);
    await page.evaluate(() => window.Playground.setText("skill", `${window.Playground.text("skill")}\n# edited\n`, { source: "edit" }));
    await expect(page.locator("#dirty")).toBeVisible();
    await page.locator(".pg-code").scrollIntoViewIfNeeded();
    s = await strip();
    expect(s).toEqual({ n: 3, overlap: [], whole: true, tappable: true, inside: true });
    // The tabs keep their whole names: ".py" is only visually hidden.
    await expect(page.locator("#tab-skill")).toHaveText("skill.py");
    await expect(page.locator("#tab-before")).toHaveText("plain.py");
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

// ------------------------------------------------------------------ 5, 13: the Everyday shelf
test("items 5 and 13: Everyday opens on global temperature, with no Boundary thumbnail", async ({ page }) => {
  const errors = watch(page);
  await page.goto(PATH);
  expect(opener.id).toBe("P3-temp");
  await expect(page.locator('#pg-pattern [data-group="P6-decision-boundary"]')).toHaveCount(0);
  // The first press on a shelf loads the manifest: the shelf stays where it was put (it
  // jumped back to Atlas for a moment, then "moved" with a glow).
  await page.evaluate(() => {
    const s = document.getElementById("playground");
    window.__shelves = [];
    new MutationObserver(() => window.__shelves.push(s.dataset.shelf)).observe(s, { attributes: true, attributeFilter: ["data-shelf"] });
  });
  await everyday(page);
  await page.waitForFunction((id) => window.Playground.entry().id === id, opener.id);
  expect(await page.evaluate(() => window.__shelves)).toEqual(["everyday"]);
  await expect(page.locator(".shelf-opt.moved")).toHaveCount(0);
  await expect(page.locator(`#pg-pattern [data-group="${opener.group}"]`)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#switch")).toBeVisible();
  await expect(page.locator("#preset-list .preset")).toHaveCount(opener.presets.length);
  expect(errors).toEqual([]);
});

// ------------------------------------------------------------------ 6. notes and warnings
test("item 6: shipped warnings are grey notes; on the visitor's own edit they are amber warnings", async ({ page }) => {
  test.setTimeout(LIVE_MS + 60000);
  const errors = watch(page);
  await page.goto(PATH);
  await page.evaluate((id) => window.Playground.selectEntry(id), noted.id);
  await page.waitForFunction((id) => window.Playground.entry().id === id, noted.id);
  const n = noted.variants.skill.counts.WARN;
  const notes = `${n} note${n === 1 ? "" : "s"}`;
  const badge = page.locator("#check-count");
  await expect(badge).toHaveText(notes);
  await expect(badge).toHaveClass(/noted/);
  await expect(page.locator("#issues")).toBeHidden();
  await badge.focus();
  await expect(page.locator("#issues")).toBeVisible();
  // Live, the shipped code still draws notes.
  await goLive(page);
  await page.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id, noted.id, { timeout: LIVE_MS });
  await expect(badge).toHaveText(notes);
  // The visitor's own edit (a comment: the figure keeps its warnings): amber "n warn".
  await page.evaluate(() => { window.__n = 0; window.Playground.on("result", () => { window.__n++; }); });
  await page.evaluate(() => window.Playground.setText("skill", `${window.Playground.text("skill")}\n# mine\n`, { source: "edit", run: true }));
  await page.waitForFunction(() => window.__n > 0, null, { timeout: LIVE_MS });
  await settled(page);
  await expect(badge).toHaveText(`${n} warn`);
  await expect(badge).toHaveClass(/warned/);
  // Reset: shipped again, notes again.
  await page.evaluate(() => { window.__n = 0; });
  await page.locator("#reset").click();
  await page.waitForFunction(() => window.__n > 0, null, { timeout: LIVE_MS });
  await expect(badge).toHaveText(notes);
  expect(errors).toEqual([]);
});

// ------------------------------------------------------------------ 7. a blocked CDN
for (const [w, opts] of [["1440", DESKTOP], ["390", PHONE]]) {
  test(`item 7: cdn.jsdelivr.net blocked at ${w}: one plain line in the run line and on the panel, the raw error below`, async ({ browser }) => {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    await page.route(/cdn\.jsdelivr\.net/, (r) => r.abort());
    await page.goto(PATH);
    await page.locator("#run").click();
    await expect(page.locator("#run-state")).toHaveAttribute("data-state", "failed", { timeout: 60000 });
    const LINE = "Python could not load (network or blocker). Run tries again.";
    await expect(page.locator("#run-state")).toHaveText(LINE);
    await expect(page.locator("#out-msg")).toHaveText(LINE);
    await expect(page.locator("#out-msg")).toBeVisible();
    await expect(page.locator("#failed")).toContainText("Details:");
    // The panel's line is where the eye is: on screen with the figure after the press.
    await page.locator("#out").scrollIntoViewIfNeeded();
    expect(await inView(page, "#out-msg")).toBe(true);
    // Run tries again (still blocked: the same line, not a stale one).
    await page.locator("#run").click();
    await expect(page.locator("#run-state")).toHaveAttribute("data-state", "failed", { timeout: 60000 });
    await expect(page.locator("#run-state")).toHaveText(LINE);
    await ctx.close();
  });
}

// ------------------------------------------------------------------ 8. a slow load
for (const [w, opts] of [["1440", DESKTOP], ["390", PHONE]]) {
  test(`item 8: a slow load at ${w}: the run line names the stage and the megabytes; Run counts seconds so far`, async ({ browser }) => {
    test.setTimeout(LIVE_MS + 60000);
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.route(/cdn\.jsdelivr\.net/, async (r) => { await new Promise((res) => setTimeout(res, 700)); await r.continue(); });
    await page.addInitScript(() => {
      window.__lines = [];
      window.__labels = [];
      window.__bars = [];
      addEventListener("DOMContentLoaded", () => {
        const rs = document.getElementById("run-state");
        new MutationObserver(() => { if (rs.dataset.state === "loading") window.__lines.push(rs.textContent); }).observe(rs, { childList: true, characterData: true, subtree: true, attributes: true });
        const run = document.getElementById("run");
        new MutationObserver(() => {
          const l = run.querySelector(".run-label"), b = run.querySelector(".run-bar");
          if (run.classList.contains("loading") && l) window.__labels.push(l.textContent);
          if (b && run.classList.contains("loading")) window.__bars.push(parseFloat(b.style.getPropertyValue("--p")) || 0);
        }).observe(run, { childList: true, characterData: true, subtree: true, attributes: true });
      });
    });
    await page.goto(PATH);
    await page.locator("#run").click();
    await live(page);
    const lines = await page.evaluate(() => window.__lines);
    const labels = await page.evaluate(() => window.__labels);
    const bars = await page.evaluate(() => window.__bars);
    expect(lines.some((l) => /^Loading Python · .+ · \d+ of \d+ MB$/.test(l)), lines.slice(-5).join(" | ")).toBe(true);
    expect(lines.some((l) => /numpy, pandas and matplotlib/.test(l))).toBe(true);
    // The megabytes only grow.
    const mb = lines.map((l) => /(\d+) of \d+ MB/.exec(l)).filter(Boolean).map((m) => Number(m[1]));
    expect(mb).toEqual([...mb].sort((a, b) => a - b));
    // Run's counter reads as time spent, never as a countdown; its bar never goes back.
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every((l) => /^\d+ s so far$/.test(l)), labels.slice(0, 5).join(" | ")).toBe(true);
    expect(bars).toEqual([...bars].sort((a, b) => a - b));
    await settled(page);
    await expect(page.locator("#run .run-label")).toHaveText("▶ Run");
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

// ------------------------------------------------------------------ 9. a dimmed picture's reason
test("item 9: a link opened on a phone: its reason is on the panel, with the figure", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  const errors = watch(page);
  const code = readFileSync(join(SHIP, first.variants.skill.script), "utf8");
  await page.goto(linkTo({ v: 1, e: first.id, s: `${code}\n# from a link\n` }));
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "held");
  await expect(page.locator("#out")).toHaveClass(/behind/);
  await expect(page.locator("#out-why")).toHaveText("Code from a link: Run draws it.");
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  expect(await inView(page, "#out-why")).toBe(true);
  // Wide, the run line beside the panel says it: the panel line is not shown.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("#out-why")).toBeHidden();
  expect(errors).toEqual([]);
  await ctx.close();
});

for (const [w, opts] of [["1440", DESKTOP], ["390", PHONE]]) {
  test(`item 9: a reload with kept edits says so in the run line at ${w}`, async ({ browser }) => {
    test.setTimeout(LIVE_MS + 60000);
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.goto(PATH);
    await page.waitForFunction(() => !!window.Playground);
    await page.evaluate(() => window.Playground.ready());
    await page.evaluate(() => window.Playground.setText("skill", `${window.Playground.text("skill")}\n# kept\n`, { source: "edit" }));
    // The session write (share.js, debounced): wait for the kept copy itself.
    await page.waitForFunction((id) => !!sessionStorage.getItem(`mpl-demo:edits:${id}`), first.id, { timeout: 10000 });
    await page.reload();
    await expect(page.locator("#out")).toHaveClass(/behind/, { timeout: 20000 });
    const KEPT = "Your edits are kept: Run draws them.";
    await expect(page.locator("#run-state")).toHaveText(KEPT);
    if (w === "390") { await expect(page.locator("#out-why")).toHaveText(KEPT); }
    else await expect(page.locator("#out-why")).toBeHidden();
    await goLive(page);
    await expect(page.locator("#out")).not.toHaveClass(/behind/);
    await expect(page.locator("#run-state")).not.toHaveText(KEPT);
    await expect(page.locator("#out-why")).toBeHidden();
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

// ------------------------------------------------------------------ 10. stale states
test("item 10: Stop never says Loading Python; Reset stops a long draw; a fixed error leaves no stale timing or status", async ({ page }) => {
  test.setTimeout(LIVE_MS * 2);
  const errors = watch(page);
  await page.goto(PATH);
  await goLive(page);
  await page.evaluate(() => {
    window.__seen = [];
    const rs = document.getElementById("run-state");
    new MutationObserver(() => window.__seen.push(`${rs.dataset.state}: ${rs.textContent}`)).observe(rs, { childList: true, characterData: true, subtree: true, attributes: true });
  });
  const shipped = await page.evaluate(() => window.Playground.text("skill"));
  // A slow draw, then Stop.
  await page.evaluate((c) => window.Playground.setText("skill", `${c}\nimport time\nt0 = time.time()\nwhile time.time() - t0 < 15:\n    pass\n`, { source: "edit" }), shipped);
  await page.locator("#run").click();
  await page.waitForFunction(() => window.Playground.stoppable(), null, { timeout: 30000 });
  await page.waitForTimeout(700);
  await page.locator("#run").click();
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "stopped", { timeout: LIVE_MS });
  const seen = await page.evaluate(() => window.__seen);
  const at = seen.findIndex((s) => /Stopping/.test(s));
  expect(at, seen.join(" | ")).toBeGreaterThanOrEqual(0);
  expect(seen.slice(at).filter((s) => /Loading Python/.test(s)), seen.join(" | ")).toEqual([]);
  await expect(page.locator("#run-state")).toHaveText("Stopped.");
  // The restart is over and Run says so: its seconds do not start again.
  await page.waitForTimeout(600);
  await expect(page.locator("#run .run-label")).toHaveText("▶ Run");
  // The slow draw again, then Reset: the draw is stopped and the shipped code drawn.
  await page.locator("#run").click();
  await page.waitForFunction(() => window.Playground.stoppable(), null, { timeout: 30000 });
  await page.evaluate(() => { window.__n = 0; window.Playground.on("result", () => { window.__n++; }); });
  await page.locator("#reset").click();
  await page.waitForFunction(() => window.__n > 0, null, { timeout: LIVE_MS });
  expect(await page.evaluate(() => window.Playground.text("skill"))).toBe(shipped);
  await expect(page.locator("#out")).not.toHaveClass(/behind/);
  // An error: no "live · n ms" beside the traceback; fixed by typing, the status and
  // the timing are the new draw's.
  await page.evaluate(() => { window.__n = 0; });
  await page.evaluate((c) => window.Playground.setText("skill", `${c}\nx = 1/0\n`, { source: "edit", run: true, reason: "run" }), shipped);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "error", { timeout: LIVE_MS });
  expect(await page.locator("#timing").evaluate((t) => getComputedStyle(t).visibility)).toBe("hidden");
  await expect(page.locator("#status")).toContainText("Error in");
  await page.evaluate((c) => window.Playground.setText("skill", c, { source: "edit", run: true, reason: "type" }), shipped);
  await page.waitForFunction(() => window.__n > 0, null, { timeout: LIVE_MS });
  await settled(page);
  expect(await page.locator("#timing").evaluate((t) => getComputedStyle(t).visibility)).toBe("visible");
  await expect(page.locator("#live-chip")).toBeVisible();
  await expect(page.locator("#status")).not.toContainText("Error");
  expect(errors).toEqual([]);
});

// ------------------------------------------------------------------ 14. the full view pans
test("item 14: a mouse drag pans the zoomed full view (no native image drag)", async ({ page }) => {
  const errors = watch(page);
  await page.goto(PATH);
  await expect(page.locator(".pg-full .full-img")).toHaveAttribute("draggable", "false");
  await page.locator(".full-open").click();
  await page.locator(".pg-full .full-img").evaluate((im) => im.decode().catch(() => {}));
  const box = await page.locator(".full-scroll").boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(".full-scroll")).toHaveClass(/actual/);
  const at = () => page.locator(".full-scroll").evaluate((s) => [s.scrollLeft, s.scrollTop]);
  const before = await at();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(cx - 12 * k, cy - 8 * k);
  await page.mouse.up();
  const after = await at();
  expect(after[0] !== before[0] || after[1] !== before[1], `${before} -> ${after}`).toBe(true);
  // The drag was a pan, not a click: still zoomed.
  await expect(page.locator(".full-scroll")).toHaveClass(/actual/);
  const style = await page.locator(".pg-full .full-img").evaluate((i) => getComputedStyle(i).userSelect);
  expect(style).toBe("none");
  expect(errors).toEqual([]);
});

// ------------------------------------------------------------------ 15. 16 px fields on touch
test("item 15: on a touch screen the editor's three layers and the selects are 16 px, and stay one metric", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  await page.goto(PATH);
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
  const m = await page.evaluate(() => ["#gutter", "#hl", "#code", "#pg-entry"].map((s) => {
    const cs = getComputedStyle(document.querySelector(s));
    return [cs.fontSize, cs.lineHeight];
  }));
  expect(m.map((x) => x[0])).toEqual(["16px", "16px", "16px", "16px"]);
  expect(new Set(m.slice(0, 3).map((x) => x[1])).size).toBe(1);
  // The highlight layer and the textarea hold the same lines at the same height: their
  // scroll heights agree (a drift of one line would be 26 px), and so does the gutter's.
  const hs = await page.evaluate(() => ["#hl", "#code", "#gutter"].map((s) => document.querySelector(s).scrollHeight));
  expect(Math.abs(hs[0] - hs[1]), hs.join(" ")).toBeLessThan(2);
  expect(Math.abs(hs[2] - hs[1]), hs.join(" ")).toBeLessThan(2);
  // Desktop is unchanged (13 px).
  await page.setViewportSize({ width: 1440, height: 900 });
  await ctx.close();
  const wide = await browser.newContext(DESKTOP);
  const p2 = await wide.newPage();
  await p2.goto(PATH);
  expect(await p2.evaluate(() => getComputedStyle(document.getElementById("code")).fontSize)).toBe("13px");
  await wide.close();
});

// ------------------------------------------------------------------ 17. tab stops
test("item 17: the strip's scroller is no tab stop; a tall traceback is", async ({ page }) => {
  test.setTimeout(LIVE_MS + 60000);
  const errors = watch(page);
  await page.goto(PATH);
  await expect(page.locator("#pg-pattern")).toHaveAttribute("tabindex", "-1");
  await goLive(page);
  const shipped = await page.evaluate(() => window.Playground.text("skill"));
  const deep = `${shipped}\ndef f(n):\n    return f(n - 1) if n else 1 / 0\nf(40)\n`;
  await page.evaluate((c) => window.Playground.setText("skill", c, { source: "edit", run: true, reason: "run" }), deep);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "error", { timeout: LIVE_MS });
  await expect(page.locator("#err-tb")).toHaveAttribute("tabindex", "0");
  await page.evaluate((c) => window.Playground.setText("skill", `${c}\nx = 1/0\n`, { source: "edit", run: true, reason: "run" }), shipped);
  await expect(page.locator("#err-tb")).not.toHaveAttribute("tabindex", "0", { timeout: LIVE_MS });
  expect(errors.filter((e) => !/ZeroDivision/.test(e))).toEqual([]);
});

// ------------------------------------------------------------------ 21, 22: the blog's chrome
test("items 21 and 22: the blog's header (71 px, Search after GitHub) and footer (feed), at 1440", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await page.goto(PATH);
  const g = await page.evaluate(() => {
    const R = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
    return { header: R(".site-header"), home: R('.site-links a[href="https://www.tvhahn.com/"]'), github: R(".site-links .site-icon"), search: R(".site-links .site-search") };
  });
  // The blog at its commit (parity measure of Dec 23, 2026): a 71 px bar, Home at 861,
  // GitHub at 1178, Search's box at 1222 (66 x 38, its "/" hint left out).
  expect(g).toEqual({ header: [0, 0, 1440, 71], home: [861, 25, 45, 20], github: [1178, 25, 20, 20], search: [1222, 16, 66, 38] });
  await expect(page.locator(".site-links .site-search")).toHaveAttribute("href", "https://www.tvhahn.com/posts/");
  await expect(page.locator(".site-links .site-search")).toHaveAttribute("aria-label", "Search");
  await expect(page.locator(".footer-rss")).toHaveAttribute("href", "https://www.tvhahn.com/feed/");
  const hrefs = await page.$$eval(".site-header a, .site-footer a", (as) => as.map((a) => a.getAttribute("href")));
  expect(hrefs.every((h) => /^https:\/\//.test(h)), hrefs.join(" ")).toBe(true);
  await ctx.close();
});

test("item 21: the phone menu: Search in its slot, labels as the blog's, Escape closes, focus moves", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  const search = page.locator(".site-phone .site-search");
  await expect(search).toBeVisible();
  expect(await search.boundingBox()).toEqual({ x: 286, y: 16, width: 40, height: 40 });
  const toggle = page.locator(".nav-menu summary");
  await expect(toggle).toHaveAttribute("aria-label", "Toggle menu");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".nav-menu")).toHaveAttribute("open", "");
  await expect(page.locator(".nav-close")).toBeFocused();
  await expect(page.locator(".nav-close")).toHaveAttribute("aria-label", "Close menu");
  // Tab stays in the panel: close, the four links, then close again.
  for (let k = 0; k < 4; k++) await page.keyboard.press("Tab");
  await expect(page.locator(".nav-panel a").last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator(".nav-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".nav-menu")).not.toHaveAttribute("open", "");
  await expect(toggle).toBeFocused();
  // "Close menu" by keyboard closes it too.
  await page.keyboard.press("Enter");
  await expect(page.locator(".nav-close")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".nav-menu")).not.toHaveAttribute("open", "");
  await expect(toggle).toBeFocused();
  // A tap outside the panel closes it (no script needed).
  await toggle.tap();
  await expect(page.locator(".nav-menu")).toHaveAttribute("open", "");
  await page.mouse.click(40, 600);
  await expect(page.locator(".nav-menu")).not.toHaveAttribute("open", "");
  expect(errors).toEqual([]);
  await ctx.close();
});
