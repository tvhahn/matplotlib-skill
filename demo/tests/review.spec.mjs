// G5 for the v3 review's findings (docs/specs/2026-12-22-playground-v3/README.md, "Review
// and fixes"), one test per finding or close group. The security findings (S1) are
// security.spec.mjs; the first line of the editor and the resting line (items 2 and 6)
// are browser.spec's first-paint and phone tests; the error and the word counts in every
// state (items 3 and 12) plates.spec's "every state".
//   cd demo && DEMO_PORT=8871 npx playwright test review.spec.mjs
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
const LIVE_MS = 180000;
const manifest = JSON.parse(readFileSync(join(SHIP, "manifest.json"), "utf8"));
const first = manifest.entries.find((e) => e.featured);
const rec = (id) => manifest.entries.find((e) => e.id === id);
const shipped = (e) => readFileSync(join(SHIP, e.variants.skill.script), "utf8");
const applyEdits = (code, edits) => { for (const ed of edits) { const at = code.indexOf(ed.old); if (at < 0) return null; code = code.slice(0, at) + ed.new + code.slice(at + ed.old.length); } return code; };

test.describe.configure({ mode: "default" });

function watch(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !blogRoot(m)) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
const live = (page) => expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_MS });
const settled = (page) => page.waitForFunction(() => /^(ok|error|ready|restarted|stopped|held)$/.test(document.querySelector("#run-state").dataset.state || ""), null, { timeout: LIVE_MS });
const goLive = async (page) => { await page.locator("#run").click(); await live(page); await settled(page); };
const code = (page) => page.inputValue("#code");
const lit = (page) => page.$$eval("#preset-list .preset", (bs) => bs.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.preset));

test("item 10, 4: one chip lit at a time, a second replaces the first, a lit chip undoes; the hint in the run line; the form name follows the code", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await goLive(page);
  const orig = shipped(first);
  const [A, B] = first.presets;
  expect(B, "the opening plate has two chips at least").toBeTruthy();
  await expect(page.locator(".pg-form")).toBeVisible();
  // A: lit, its hint in the run line.
  await page.locator(`.preset[data-preset="${A.id}"]`).click();
  await settled(page);
  expect(await lit(page)).toEqual([A.id]);
  expect(await code(page)).toBe(applyEdits(orig, A.edits));
  await expect(page.locator("#run-state")).toHaveText(A.hint);
  await expect(page.locator("#run-state")).toHaveClass(/hint/);
  await expect(page.locator(".pg-form")).toBeVisible(); // still the plate's own code, with a chip
  // B replaces A.
  await page.locator(`.preset[data-preset="${B.id}"]`).click();
  await settled(page);
  expect(await lit(page)).toEqual([B.id]);
  expect(await code(page)).toBe(applyEdits(orig, B.edits));
  await expect(page.locator("#run-state")).toHaveText(B.hint);
  // B again undoes it.
  await page.locator(`.preset[data-preset="${B.id}"]`).click();
  await settled(page);
  expect(await lit(page)).toEqual([]);
  expect(await code(page)).toBe(orig);
  await expect(page.locator("#run-state")).not.toHaveClass(/hint/);
  // With an edit of the visitor's: A then B keep it, and B replaces A.
  await page.evaluate(() => { const ta = document.querySelector("#code"); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
  await page.keyboard.type("# mine\n");
  await settled(page);
  await expect(page.locator(".pg-form")).toBeHidden(); // edited beyond the plate's own code
  await page.locator(`.preset[data-preset="${A.id}"]`).click();
  await settled(page);
  expect(await code(page)).toBe(applyEdits(orig, A.edits) + "# mine\n");
  expect(await lit(page)).toEqual([A.id]);
  await page.locator(`.preset[data-preset="${B.id}"]`).click();
  await settled(page);
  expect(await code(page)).toBe(applyEdits(orig, B.edits) + "# mine\n");
  expect(await lit(page)).toEqual([B.id]);
  // The next edit ends the hint.
  await page.keyboard.type("# more\n");
  await expect(page.locator("#run-state")).not.toHaveText(B.hint);
  // Badge (item 4): the opening plate is clean, a tick and nothing else (item 8 of the
  // second review chose it for that: cycle-plot, the opener before, shipped "1 warn");
  // a warning gets no tick, and a plate's shipped warnings wait behind the badge. The
  // warnings are checked on the first quick plate that ships some (cycle-plot today).
  await page.locator("#reset").click();
  await settled(page);
  expect(first.variants.skill.counts).toEqual({ ERROR: 0, WARN: 0, STYLE: 0 });
  await expect(page.locator("#check-count")).toHaveText("✓ clean");
  await expect(page.locator("#check-count")).toHaveClass(/clean/);
  await expect(page.locator("#issues")).toBeHidden();
  const warned = manifest.entries.find((e) => e.kind === "plate" && e.live === "type" && e.variants.skill.counts.WARN && !e.variants.skill.counts.ERROR && !e.variants.skill.counts.STYLE);
  await page.evaluate((id) => window.Playground.selectEntry(id), warned.id);
  await page.waitForFunction((id) => window.Playground.entry().id === id, warned.id);
  await settled(page);
  // Shipped code: its warnings are notes, in grey (pre-publish sweep, item 6; amber "n
  // warn" is for the visitor's own edits, sweep.spec).
  const nw = warned.variants.skill.counts.WARN;
  await expect(page.locator("#check-count")).toHaveText(`${nw} note${nw === 1 ? "" : "s"}`);
  await expect(page.locator("#check-count")).toHaveClass(/noted/);
  await expect(page.locator("#issues")).toBeHidden();
  await page.locator("#check-count").focus();
  await expect(page.locator("#issues")).toBeVisible();
  // Chips wrap rather than clip (item 10): every chip of a four-chip pattern is inside
  // the bench's column at 1440.
  const many = manifest.entries.find((e) => e.kind !== "plate" && (e.presets || []).length >= 3);
  await page.evaluate((id) => window.Playground.selectEntry(id, { autoRun: false }), many.id);
  await expect(page.locator("#preset-list .preset")).toHaveCount(many.presets.length);
  const boxes = await page.$$eval("#preset-list .preset", (bs) => { const foot = document.querySelector(".code-foot").getBoundingClientRect(); return bs.map((b) => { const r = b.getBoundingClientRect(); return r.left >= foot.left - 1 && r.right <= foot.right + 1 && r.width > 0; }); });
  expect(boxes.every(Boolean)).toBe(true);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("item 5: an endless loop on any plate turns Run into Stop after 2 s; leaving it draws the chart now open, no stale error", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await goLive(page);
  expect(first.live).not.toBe("run");
  await page.evaluate(() => window.Playground.setText("skill", window.Playground.text("skill").replace("\nROOT =", "\nwhile True:\n    pass\nROOT =")));
  await page.locator("#run").click();
  await expect(page.locator("#run-state")).toHaveText(/^Running .+… \d+ s$/, { timeout: 6000 });
  await expect(page.locator("#run .run-label")).toHaveText(/^■ \d+ s$/);
  await expect(page.locator("#run")).toHaveAccessibleName(/^Stop, ■ \d+ s$/);
  // Stop: Python restarts, the chart stays as it was, dimmed with a blank badge (the code
  // is not it; second review, item 6: it was marked "stale" and kept its badge).
  await page.locator("#run").click();
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "stopped", { timeout: LIVE_MS });
  await expect(page.locator("#out")).toHaveClass(/behind/);
  await expect(page.locator("#check-count")).toHaveText("");
  await expect(page.locator("#run .run-label")).toHaveText("▶ Run");
  // Again, and this time another chart is opened during the loop: it is drawn.
  await page.locator("#run").click();
  await expect(page.locator("#run .run-label")).toHaveText(/^■ \d+ s$/, { timeout: 6000 });
  const other = manifest.entries.find((e) => e.kind === "plate" && e.id !== first.id && e.live === "type");
  await page.locator(`#pg-pattern [data-group="${other.id}"]`).click();
  await page.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id, other.id, { timeout: LIVE_MS });
  await expect(page.locator("#run-error")).toBeHidden();
  expect(await page.locator("#run-state").getAttribute("data-state")).not.toBe("error");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("item 7: a scipy plate says Loading only while loading, then Running; after a Stop the code, chart and chip agree", async ({ browser }) => {
  test.setTimeout(400000);
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await goLive(page);
  const sci = manifest.entries.find((e) => e.id === "ship-tracks");
  await page.evaluate((id) => window.Playground.selectEntry(id), sci.id);
  const seen = [];
  await page.exposeFunction("__line", (t) => seen.push(t));
  await page.evaluate(() => new MutationObserver(() => window.__line(document.querySelector("#run-state").textContent)).observe(document.querySelector("#run-state"), { childList: true, characterData: true, subtree: true }));
  await page.locator("#run").click();
  await page.waitForFunction(() => window.__demo.last && window.__demo.last.entry === "ship-tracks", null, { timeout: LIVE_MS });
  const loading = seen.filter((t) => /^Loading scipy/.test(t));
  const running = seen.filter((t) => /^Running ship-tracks\.py… \d+ s$/.test(t));
  expect(loading.length, seen.join(" | ")).toBeGreaterThan(0);
  expect(running.length, seen.join(" | ")).toBeGreaterThan(0);
  // Every "Loading" line comes before the first "Running … n s" line.
  expect(seen.lastIndexOf(loading[loading.length - 1])).toBeLessThan(seen.indexOf(running[0]));
  // A chip on this "run" plate draws; Stop it: the chip stays lit with its edit in the
  // code, the edited dot shows, the chart is dimmed and its badge blank.
  const chip = sci.presets[0];
  await page.locator(`.preset[data-preset="${chip.id}"]`).click();
  await expect(page.locator("#run .run-label")).toHaveText(/^■ \d+ s$/, { timeout: 10000 });
  await page.waitForTimeout(1200);
  await page.locator("#run").click();
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "stopped", { timeout: LIVE_MS });
  expect(await lit(page)).toEqual([chip.id]);
  expect(await code(page)).toBe(applyEdits(shipped(sci), chip.edits));
  await expect(page.locator("#dirty")).toBeVisible();
  await expect(page.locator("#out")).toHaveClass(/behind/);
  await expect(page.locator("#check-count")).toHaveText("");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("item 13: a link over your edits keeps them; a failed start can be retried; a hash in the address bar is not a link on reload", async ({ browser }) => {
  // A failed start, then Run again once the CDN answers.
  const ctx0 = await browser.newContext(DESKTOP);
  let block = true;
  await ctx0.route(/cdn\.jsdelivr\.net/, (r) => (block ? r.abort() : r.continue()));
  const p0 = await ctx0.newPage();
  await p0.goto(PATH);
  await p0.locator("#run").click();
  await expect(p0.locator("#run-state")).toHaveAttribute("data-state", "failed", { timeout: 60000 });
  await expect(p0.locator("#failed")).toBeVisible();
  block = false;
  await p0.locator("#run").click();
  await live(p0);
  await expect(p0.locator("#failed")).toBeHidden();
  await ctx0.close();

  const ctx = await browser.newContext(DESKTOP); // no clipboard permission: the address bar
  await ctx.route(/cdn\.jsdelivr\.net/, () => {});
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await page.evaluate(() => window.Playground.ready());
  const orig = shipped(first);
  // Typed by the visitor (source "edit"): an unlabelled setText clears nothing since the
  // second review (app.js "Cleared texts").
  await page.evaluate((t) => window.Playground.setText("skill", t, { source: "edit" }), orig + "# mine\n");
  await page.waitForTimeout(600);
  // A link to the same chart with other code, opened in this tab.
  const theirs = orig + "# theirs\n";
  const hash = "#mpl=1." + deflateRawSync(Buffer.from(JSON.stringify({ v: 1, e: first.id, s: theirs }))).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await page.evaluate((h) => { location.hash = h; }, hash);
  await expect.poll(() => code(page)).toBe(theirs);
  await expect(page.locator(".link-prior")).toBeVisible();
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "held");
  await page.locator(".link-prior").click();
  expect(await code(page)).toBe(orig + "# mine\n");
  await expect(page.locator(".link-prior")).toBeHidden();
  expect(await page.evaluate(() => window.Playground.untrusted())).toBe(false);
  // No clipboard: the link goes into the address bar; a reload keeps the kept edits.
  await page.evaluate((t) => window.Playground.setText("skill", t, { source: "edit" }), orig + "# mine, later\n");
  await page.locator(".share-link").click();
  await expect(page.locator(".share-link")).toHaveText(/in address bar/);
  expect(page.url()).toContain("#mpl=");
  await page.waitForTimeout(600);
  await page.reload();
  await page.evaluate(() => window.Playground.ready());
  await expect.poll(() => code(page)).toBe(orig + "# mine, later\n");
  expect(await page.evaluate(() => document.documentElement.dataset.link)).toBeUndefined();
  expect(new URL(page.url()).hash).toBe("");
  expect(errors.filter((e) => !/ERR_FAILED|Failed to load/.test(e))).toEqual([]);
  await ctx.close();
});

test("item 9: on a phone the chips come right under the chart's row, before the code, in the first screen; a chip brings the whole chart into view", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  await page.goto(PATH);
  const box = async (sel) => page.locator(sel).first().boundingBox();
  const fig = await box(".pg-matte"), row = await box(".out-row"), chips = await box(".presets"), ed = await box(".pg-code");
  expect(row.y).toBeGreaterThan(fig.y + fig.height - 1);
  expect(chips.y).toBeGreaterThan(row.y + row.height - 1);
  expect(ed.y).toBeGreaterThan(chips.y + chips.height - 1);
  expect(chips.y, "the chips start within the first screen").toBeLessThan(844);
  // Live, scrolled down to the code: a chip tap brings the whole chart back.
  await page.locator("#run").tap();
  await live(page);
  await settled(page);
  await page.evaluate(() => document.querySelector(".pg-code").scrollIntoView({ block: "start" }));
  await page.locator(".preset").first().tap();
  await expect.poll(async () => page.evaluate(() => { const r = document.querySelector(".pg-matte").getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }), { timeout: 5000 }).toBe(true);
  await ctx.close();
});

test("item 12, 14: the use caption, proof beside the badge, one-line rows at 1440, whole thumbnail labels, a readable header", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  await ctx.route(/cdn\.jsdelivr\.net/, () => {});
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.evaluate(() => window.Playground.ready());
  const use = page.locator(".pg-use");
  await expect(use).toHaveText(`Use when: ${first.use_when}`);
  // Second review, item 9: two lines tall at 1440 (the row under it stands at one height
  // on every plate; it was one line with an ellipsis); the opener's sentence shows whole.
  expect(await use.evaluate((el) => { const lh = parseFloat(getComputedStyle(el).lineHeight), h = el.getBoundingClientRect().height; return el.getClientRects().length === 1 && h > 1.6 * lh && h < 2.4 * lh && el.scrollHeight <= el.clientHeight + 1; })).toBe(true);
  expect(await use.getAttribute("title")).toBe(`Use when: ${first.use_when}`);
  // proof sits right after the badge, a button with a border like the full-size one.
  expect(await page.evaluate(() => document.querySelector("#check-count").nextElementSibling.id)).toBe("dl-proof");
  expect(await page.evaluate(() => getComputedStyle(document.querySelector("#dl-proof")).borderTopStyle)).toBe("solid");
  // Every chart's row is one line at 1440, the compare switch included.
  const wrapped = [];
  for (const e of manifest.entries.filter((x) => x.playground !== false)) {
    await page.evaluate((id) => window.Playground.selectEntry(id, { autoRun: false }), e.id);
    const lines = await page.evaluate(() => {
      const kids = [...document.querySelector("#playground .out-row").children].filter((k) => k.getClientRects().length);
      const b0 = Math.max(...kids.map((k) => k.getBoundingClientRect().top));
      return kids.some((k) => k.getBoundingClientRect().bottom <= b0) ? 2 : 1;
    });
    if (lines > 1) wrapped.push(e.id);
  }
  expect(wrapped).toEqual([]);
  // A thumbnail's label shows whole on hover, even on a narrow portrait thumbnail.
  await page.locator('.shelf input[value="atlas"]').check({ force: true });
  const narrow = await page.$$eval("#pg-pattern .thumb", (ts) => ts.filter((t) => t.getClientRects().length).map((t) => [t.dataset.group, t.getBoundingClientRect().width]).sort((a, b) => a[1] - b[1])[0][0]);
  await page.locator(`#pg-pattern [data-group="${narrow}"]`).hover();
  expect(await page.$eval(`#pg-pattern [data-group="${narrow}"] .thumb-label`, (l) => l.scrollWidth <= l.clientWidth + 1)).toBe(true);
  // The sticky header is nearly opaque, so a pale figure under it never shows through.
  const alpha = await page.evaluate(() => Number((/rgba?\([^)]*?,\s*([\d.]+)\)/.exec(getComputedStyle(document.querySelector(".site-header"), "::before").backgroundColor) || [0, 1])[1]));
  expect(alpha).toBeGreaterThanOrEqual(0.9);
  await ctx.close();
});

test("item 8 (with the agent's owndata.spec tests): a file in use leaves the Atlas bright, and its x ends it", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  await ctx.route(/cdn\.jsdelivr\.net/, () => {});
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.evaluate(() => window.Playground.ready());
  await page.evaluate(() => window.OwnData.useText("fruit,kg\napple,3\nbanana,5\ncherry,1.5\n", "my.csv"));
  await expect(page.locator("#od-map")).toBeVisible();
  await page.locator('.shelf input[value="atlas"]').check({ force: true });
  expect(await page.$$eval('#pg-pattern .thumb[data-shelf="atlas"].od-off', (t) => t.length)).toBe(0);
  await page.locator(`#pg-pattern [data-group="${first.id}"]`).click();
  await expect(page.locator(".od-sample")).toBeVisible();
  await expect(page.locator(".od-stop")).toHaveAccessibleName(/my\.csv/);
  await page.locator(".od-stop").click();
  expect(await page.evaluate(() => "owndata" in document.documentElement.dataset)).toBe(false);
  await ctx.close();
});
