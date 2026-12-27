// G5 for the second review's findings on the bench (docs/specs/2026-12-22-playground-v3/
// README.md, "Second review"): item 3 (the proof dialog's rules restyled the row), item 5
// (proof before Python), item 6 (a full-brightness picture and a badge beside code that
// did not draw them) and item 10's Reset. The security items are security.spec.mjs, the
// phone and caption items phone.spec.mjs, the chooser owndata.spec.mjs, the opener and its
// clamp plates.spec.mjs and test_demo_parity.py.
//   cd demo && DEMO_PORT=8880 npx playwright test second.spec.mjs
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
const EVERYDAY = manifest.entries.find((e) => e.id === "P1-femto");
const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const linkTo = (state) => `${PATH}#mpl=1.${b64url(deflateRawSync(Buffer.from(JSON.stringify(state))))}`;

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
// What the picture and its badge say about the code on view.
const shown = (page) => page.evaluate(() => ({
  behind: document.querySelector("#out").classList.contains("behind"),
  badge: document.querySelector("#check-count").textContent,
  timing: getComputedStyle(document.querySelector("#timing")).visibility,
  issues: !document.querySelector("#issues").hidden,
}));
const row = (page) => page.evaluate(() => {
  const r = document.querySelector("#playground .out-row"), b = document.querySelector("#dl-proof");
  const cs = getComputedStyle(b);
  return { h: Math.round(r.getBoundingClientRect().height), font: `${cs.fontFamily} ${cs.fontSize}`, w: Math.round(b.getBoundingClientRect().width) };
});
const openProof = async (page) => {
  await page.locator("#dl-proof").click();
  await expect(page.locator(".proof-dlg[open] .proof-img")).toBeVisible({ timeout: LIVE_MS });
  await page.keyboard.press("Escape");
  await expect(page.locator(".proof-dlg[open]")).toHaveCount(0);
};

for (const [w, opts] of [["1440", DESKTOP], ["390", PHONE]]) {
  test(`item 3: the proof dialog's rules leave the row alone, on both shelves, at ${w}`, async ({ browser }) => {
    test.setTimeout(LIVE_MS + 120000);
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.goto(PATH);
    await goLive(page);
    // Everyday first (the review saw its row wrap), then the Atlas.
    await page.evaluate((id) => window.Playground.selectEntry(id), EVERYDAY.id);
    await page.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id, EVERYDAY.id, { timeout: LIVE_MS });
    await settled(page);
    const before = await row(page);
    await openProof(page);
    expect(await row(page)).toEqual(before);
    await page.evaluate((id) => window.Playground.selectEntry(id), first.id);
    await settled(page);
    const atlas = await row(page);
    await openProof(page);
    expect(await row(page)).toEqual(atlas);
    // And back on Everyday after a proof: the same row as before any.
    await page.evaluate((id) => window.Playground.selectEntry(id), EVERYDAY.id);
    await settled(page);
    expect(await row(page)).toEqual(before);
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

test("item 5: proof pressed before Python starts Python, counts on the button, draws, then opens the sheet", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 60000);
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await expect(page.locator("#dl-proof")).toBeEnabled();
  await page.locator("#dl-proof").click();
  await expect(page.locator("html")).toHaveAttribute("data-py-start", "proof");
  await expect(page.locator("#dl-proof")).toHaveText(/^proof \d+ s$/);
  await expect(page.locator("#dl-proof")).toHaveAttribute("aria-busy", "true");
  // The sheet opens by itself once the chart on view is drawn live.
  await expect(page.locator(".proof-dlg[open] .proof-img")).toBeVisible({ timeout: LIVE_MS });
  expect(await page.evaluate(() => window.__demo.last && window.__demo.last.entry)).toBe(first.id);
  await expect(page.locator("#dl-proof")).toHaveText("proof");
  await expect(page.locator("#dl-proof")).not.toHaveAttribute("aria-busy", /.*/);
  await page.keyboard.press("Escape");
  // After an edit the picture is no longer the code's: a press draws it first.
  await page.evaluate(() => window.Playground.setText("skill", window.Playground.text("skill") + "\n# edited\n", { source: "edit" }));
  await settled(page);
  await page.locator("#dl-proof").click();
  await expect(page.locator(".proof-dlg[open] .proof-img")).toBeVisible({ timeout: LIVE_MS });
  expect(await page.evaluate(() => window.Playground.drawn())).toBe(true);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("item 5: on a link's code, proof draws nothing and says the code waits for Run", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const shipped = readFileSync(join(SHIP, first.variants.skill.script), "utf8");
  await page.goto(linkTo({ v: 1, e: first.id, s: `${shipped}\n# from a link\n` }));
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "held");
  await expect(page.locator("#dl-proof")).toBeEnabled();
  await page.locator("#dl-proof").click();
  await page.waitForTimeout(1500);
  await expect(page.locator(".proof-dlg[open]")).toHaveCount(0);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "held");
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart || "")).toBe("");
  await ctx.close();
});

test("item 6: after a link or a reload with kept edits the picture is dimmed and the badge blank, until that code is drawn", async ({ browser }) => {
  test.setTimeout(LIVE_MS * 2);
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  // At rest: the shipped picture beside the shipped code, its badge on.
  await page.goto(PATH);
  await page.evaluate(() => window.Playground.ready());
  let s = await shown(page);
  expect(s.behind).toBe(false);
  expect(s.badge).not.toBe("");
  // A link: its code is not what drew the picture.
  const shipped = readFileSync(join(SHIP, first.variants.skill.script), "utf8");
  await page.evaluate((h) => { location.hash = h; }, linkTo({ v: 1, e: first.id, s: `${shipped}\n# linked\n` }).slice(PATH.length));
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "held");
  s = await shown(page);
  expect(s).toEqual({ behind: true, badge: "", timing: "hidden", issues: false });
  // Run draws it: the picture is the code's again.
  await page.locator("#run").click();
  await live(page);
  await page.waitForFunction(() => !document.querySelector("#out").classList.contains("behind"), null, { timeout: LIVE_MS });
  s = await shown(page);
  expect(s.badge).not.toBe("");
  expect(s.timing).toBe("visible");
  await ctx.close();

  // A reload with kept edits: the kept code beside the shipped picture is dimmed too.
  const ctx2 = await browser.newContext(DESKTOP);
  const page2 = await ctx2.newPage();
  await page2.goto(PATH);
  await page2.evaluate(() => window.Playground.ready());
  await page2.evaluate(() => window.Playground.setText("skill", window.Playground.text("skill") + "\n# kept\n", { source: "edit" }));
  expect((await shown(page2)).behind).toBe(true); // before Python, too
  await page2.waitForTimeout(700); // the session write
  await page2.reload();
  await expect.poll(() => page2.inputValue("#code")).toContain("# kept");
  s = await shown(page2);
  expect(s).toEqual({ behind: true, badge: "", timing: "hidden", issues: false });
  await goLive(page2);
  await page2.waitForFunction(() => !document.querySelector("#out").classList.contains("behind"), null, { timeout: LIVE_MS });
  expect((await shown(page2)).badge).not.toBe("");
  // Typing does not flicker: a redraw is on its way, so nothing dims meanwhile.
  await page2.evaluate(() => { const ta = document.querySelector("#code"); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
  const seen = [];
  await page2.exposeFunction("__dim", (v) => seen.push(v));
  await page2.evaluate(() => new MutationObserver(() => window.__dim(document.querySelector("#out").classList.contains("behind"))).observe(document.querySelector("#out"), { attributes: true, attributeFilter: ["class"] }));
  await page2.keyboard.type("# typed\n");
  await page2.waitForTimeout(2500);
  expect(seen.filter(Boolean)).toEqual([]);
  expect(errors.filter((e) => !/ERR_/.test(e))).toEqual([]);
  await ctx2.close();
});

test("item 10: Reset brings the editor back to the plate's first adaptable line", async ({ browser }) => {
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.evaluate(() => window.Playground.ready());
  const top = () => page.evaluate(() => { const ta = document.querySelector("#code"); const cs = getComputedStyle(ta); return Math.round((ta.scrollTop - parseFloat(cs.paddingTop)) / parseFloat(cs.lineHeight)) + 1; });
  expect(first.adapt_line).toBeGreaterThan(1);
  expect(await top()).toBe(first.adapt_line);
  await page.evaluate(() => window.Playground.setText("skill", window.Playground.text("skill") + "\n# end\n", { source: "edit" }));
  await page.evaluate(() => { const ta = document.querySelector("#code"); ta.scrollTop = ta.scrollHeight; });
  expect(await top()).toBeGreaterThan(first.adapt_line + 20);
  await page.locator("#reset").click();
  await expect.poll(top).toBe(first.adapt_line);
  await ctx.close();
});
