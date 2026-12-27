// G5 for share.js and sw.js (plan moves 4 and 5): share links, session keep, intent
// preload, the loader in the Run button, the strip's keys, and the service worker.
//   cd demo && DEMO_PORT=8821 npx playwright test share.spec.mjs   (one test also serves DEMO_PORT + 1)
// Timings and facts go to demo/.cache/share-facts.json.
import { blogRoot } from "./blog-root.mjs";
import { test, expect } from "@playwright/test";
import { cpSync, mkdtempSync, utimesSync, readFileSync, mkdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.DEMO_OUT || join(DEMO, "dist");
const SCREENS = process.env.SHARE_SCREENS || join(DEMO, ".cache", "screens");
const manifest = JSON.parse(readFileSync(join(OUT, "matplotlib-demo", "manifest.json"), "utf8"));
const PLAYABLE = manifest.entries.filter((e) => e.playground !== false);
const groupOf = (e) => e.group || e.pattern_file.replace(/\.md$/, "");
const GROUPS = [...new Set(PLAYABLE.map(groupOf))];
const npz = (e) => e.data_kind === "npz" || /\.npz$/.test(e.data_as || "");
// The chart the page opens on (catalog first_entry, an atlas plate).
const first = manifest.entries.find((e) => e.featured) || PLAYABLE[0];
const other = PLAYABLE.find((e) => groupOf(e) !== groupOf(first) && !npz(e));
// An entry whose data file is small enough to travel in a link with it.
// (A pattern entry: their data text is loaded with the chart; a plate's loads on demand.)
const small = PLAYABLE.find((e) => e.kind !== "plate" && !npz(e) && statSync(join(OUT, "matplotlib-demo", e.data)).size < 2500);
const PATH = "/matplotlib-demo/";
const LIVE_MS = 120000;
// 100, not 75: the limit rose for one thing only, the open plate's use_when caption under
// the panel (.pg-use, about 25 words), which shows what v3 is for (v3 review, item 12).
// Without the caption every state stayed under 75.
const WORD_LIMIT = 100;
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
mkdirSync(join(DEMO, ".cache"), { recursive: true });
mkdirSync(SCREENS, { recursive: true });
const facts = {};
const record = (k, v) => { facts[k] = v; writeFileSync(join(DEMO, ".cache", "share-facts.json"), JSON.stringify(facts, null, 1)); };

test.describe.configure({ mode: "serial" });

function watch(page) {
  const errors = [];
  page.on("console", (m) => { if ((m.type() === "error" && !blogRoot(m)) || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
const cdnReqs = (page) => {
  const reqs = [];
  page.on("request", (r) => { if (/cdn\.jsdelivr\.net/.test(r.url())) reqs.push(r.url()); });
  return reqs;
};
// A context whose CDN never answers: Python never arrives, the static page stays.
async function stalled(browser, opts) {
  const ctx = await browser.newContext(opts);
  await ctx.route(/cdn\.jsdelivr\.net/, () => {});
  return ctx;
}
const ready = (page) => page.evaluate(() => window.Playground.ready());
// Open an entry through the strip (and the dataset menu) and wait until its texts are in.
async function openEntry(page, e) {
  // The strip shows one shelf (atlas.js): plates on "atlas", patterns on "everyday".
  const t = page.locator(`#pg-pattern [data-group="${groupOf(e)}"]`);
  if (!(await t.isVisible())) await page.locator(`.shelf input[value="${e.kind === "plate" ? "atlas" : "everyday"}"]`).check();
  await t.click();
  await expect(page.locator(`#pg-pattern [data-group="${groupOf(e)}"]`)).toHaveAttribute("aria-pressed", "true");
  if ((await page.inputValue("#pg-entry")) !== e.id) await page.selectOption("#pg-entry", e.id);
  // Playground.text() gives the editor's text while an entry's own texts load: wait for
  // the texts themselves (originals() shares the opening's load).
  await expect.poll(() => page.evaluate(async (id) => { await window.Playground.originals(id); return window.Playground.entry().id; }, e.id)).toBe(e.id);
}
const goLive = async (page) => {
  await page.locator("#run").click();
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_MS });
};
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
const axeRun = async (page) => {
  const require = createRequire(import.meta.url);
  await page.evaluate(readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const res = await page.evaluate(async () => await window.axe.run(document, { resultTypes: ["violations"] }));
  return res.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
};

test("link: copy a link, open it elsewhere: same chart and code, edited, no Python", async ({ browser }) => {
  const ctx = await stalled(browser, DESKTOP);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await expect(page.locator(".share-link")).toHaveText("link");
  await openEntry(page, other);
  const edited = await page.evaluate(() => {
    const t = window.Playground.text("skill").replace(/\n/, "\n# shared from a test <b>not html</b>\n");
    window.Playground.setText("skill", t, { mark: true });
    return t;
  });
  await page.locator(".share-link").click();
  await expect(page.locator(".share-link")).toHaveText(/^copied$/);
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toMatch(/#mpl=1\.[A-Za-z0-9_-]+$/);
  record("link_length_code_edit", url.length);

  const ctx2 = await stalled(browser, DESKTOP);
  const page2 = await ctx2.newPage();
  const errors2 = watch(page2);
  const cdn = cdnReqs(page2);
  await page2.goto(url);
  await expect(page2.locator("html")).toHaveAttribute("data-link", "edited");
  await expect(page2.locator(`#pg-pattern [data-group="${groupOf(other)}"]`)).toHaveAttribute("aria-pressed", "true");
  expect(await page2.inputValue("#code")).toBe(edited);
  await expect(page2.locator("#dirty")).toBeVisible();
  await expect(page2.locator("#dirty")).toHaveClass(/linked/);
  await expect(page2.locator("#run")).toHaveClass(/nudge/);
  expect(await page2.$$eval("#hl b", (b) => b.length)).toBe(0); // text, never markup
  expect(new URL(page2.url()).hash).toBe(""); // the hash is consumed
  await page2.waitForTimeout(1000);
  expect(cdn).toEqual([]);
  expect(await page2.evaluate(() => document.documentElement.dataset.pyStart)).toBeUndefined();
  expect(await page2.$eval("#out-img", (i) => i.getAttribute("src"))).toBe(other.variants.skill.prerender);
  await page2.screenshot({ path: join(SCREENS, "share-1440-opened-link.png") });
  // Reset clears the link state.
  await page2.locator("#reset").click();
  await expect(page2.locator("#dirty")).toBeHidden();
  await expect(page2.locator("#run")).not.toHaveClass(/nudge/);
  expect(errors).toEqual([]);
  expect(errors2).toEqual([]);
  await ctx.close();
  await ctx2.close();
});

test("link: data rides along when small, is dropped first, then 'too long'", async ({ browser }) => {
  const ctx = await stalled(browser, DESKTOP);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await ready(page);
  await openEntry(page, small);
  // A small data edit travels in the link.
  const data = await page.evaluate(() => {
    const d = window.Playground.text("data") + "\n";
    window.Playground.setText("data", d);
    return d;
  });
  await page.locator(".share-link").click();
  await expect(page.locator(".share-link")).toHaveText(/^copied$/);
  const withData = await page.evaluate(() => navigator.clipboard.readText());
  const page2 = await ctx.newPage();
  await page2.goto("about:blank");
  await page2.goto(withData);
  await expect(page2.locator("html")).toHaveAttribute("data-link", "edited");
  expect(await page2.evaluate(() => window.Playground.text("data"))).toBe(data);
  await page2.close();
  // Incompressible data too big for the link: dropped, code still shared.
  await page.evaluate(() => {
    let s = "x,y\n";
    for (let i = 0; i < 1500; i++) s += `${Math.random().toString(36).slice(2)},${Math.random()}\n`;
    window.Playground.setText("data", s);
  });
  await page.locator(".share-link").click();
  await expect(page.locator(".share-link")).toHaveText(/^copied, code only$/);
  const codeOnly = await page.evaluate(() => navigator.clipboard.readText());
  expect(codeOnly.length).toBeLessThanOrEqual(8000);
  // Code alone too big: nothing copied, a quiet "too long".
  await page.evaluate(() => {
    let s = window.Playground.text("skill");
    for (let i = 0; i < 600; i++) s += `# ${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}\n`;
    window.Playground.setText("skill", s);
  });
  await page.locator(".share-link").click();
  await expect(page.locator(".share-link")).toHaveText(/^too long$/);
  await expect(page.locator(".share-link")).toHaveText(/^link$/, { timeout: 5000 });
  await ctx.close();
});

test("link: hostile or broken hashes are ignored", async ({ browser }) => {
  const ctx = await stalled(browser, DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  const code0 = (await (await page.request.get(PATH + first.variants.skill.script)).text());
  // Uncompressed form (0.), an unknown entry, a bad payload, a huge hash.
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  for (const hash of [
    `#mpl=0.${b64({ v: 1, e: "../../etc", s: "x" })}`,
    `#mpl=0.${b64({ v: 1, e: "no-such-entry", s: "x" })}`,
    `#mpl=0.${b64({ v: 1, e: first.id, s: 42 })}`,
    "#mpl=1.!!!!",
    "#mpl=1.AAAA",
    `#mpl=0.${"A".repeat(30000)}`,
  ]) {
    await page.goto("about:blank");
    await page.goto(PATH + hash);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.dataset.link)).toBeUndefined();
    expect(await page.inputValue("#code")).toBe(code0);
  }
  // The plain (uncompressed) form works, and markup in it stays text.
  const evil = '<img src=x onerror="window.__pwned=1">\n' + code0;
  await page.goto("about:blank");
  await page.goto(PATH + `#mpl=0.${b64({ v: 1, e: first.id, s: evil })}`);
  await expect(page.locator("html")).toHaveAttribute("data-link", "edited");
  expect(await page.inputValue("#code")).toBe(evil);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  expect(await page.$$eval("#playground img[src='x']", (x) => x.length)).toBe(0);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("session: a reload keeps the edits and the open chart; Reset forgets them", async ({ browser }) => {
  const ctx = await stalled(browser, DESKTOP);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await openEntry(page, other);
  const edited = await page.evaluate(() => {
    const t = window.Playground.text("skill") + "# kept across a reload\n";
    window.Playground.setText("skill", t, { source: "edit" });
    return t;
  });
  await page.waitForTimeout(800); // the save is debounced
  await page.reload();
  await expect(page.locator(`#pg-pattern [data-group="${groupOf(other)}"]`)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.inputValue("#code")).toBe(edited);
  await expect(page.locator("#dirty")).toBeVisible();
  await page.locator("#reset").click();
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.locator(`#pg-pattern [data-group="${groupOf(other)}"]`)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.inputValue("#code")).not.toContain("# kept across a reload");
  await expect(page.locator("#dirty")).toBeHidden();
  // A fresh visit with nothing kept fetches nothing beyond the page.
  const ctx2 = await stalled(browser, DESKTOP);
  const page2 = await ctx2.newPage();
  const reqs = [];
  page2.on("request", (r) => reqs.push(r.url()));
  await page2.goto(PATH);
  await page2.waitForTimeout(1200);
  expect(reqs.filter((u) => /manifest\.json|\/py\/|\/data\/|jsdelivr/.test(u))).toEqual([]);
  await ctx.close();
  await ctx2.close();
});

test("intent: resting on the code starts Python on desktop; the chart and switch do not; phones never", async ({ browser }) => {
  const ctx = await stalled(browser, DESKTOP);
  const page = await ctx.newPage();
  const cdn = cdnReqs(page);
  await page.goto(PATH);
  const img = await page.locator("#out-img").boundingBox();
  await page.mouse.move(img.x + img.width / 2, img.y + img.height / 2, { steps: 5 });
  // Crossing the code quickly on the way somewhere else is not intent.
  const code = await page.locator("#code").boundingBox();
  await page.mouse.move(code.x + 40, code.y + 40);
  await page.mouse.move(img.x + 20, img.y + 20);
  await page.waitForTimeout(800);
  expect(cdn).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBeUndefined();
  await page.mouse.move(code.x + 60, code.y + 60, { steps: 3 });
  await expect(page.locator("html")).toHaveAttribute("data-py-start", "intent");
  await expect.poll(() => cdn.length).toBeGreaterThan(0);
  await ctx.close();
  // Focus counts as intent too (keyboard users).
  const ctxF = await stalled(browser, DESKTOP);
  const pageF = await ctxF.newPage();
  await pageF.goto(PATH);
  await pageF.locator("#code").focus();
  await expect(pageF.locator("html")).toHaveAttribute("data-py-start", "intent");
  await ctxF.close();
  // Phones: touching and focusing the code is not consent.
  const ctxP = await stalled(browser, PHONE);
  const pageP = await ctxP.newPage();
  const cdnP = cdnReqs(pageP);
  await pageP.goto(PATH);
  await pageP.locator("#code").tap();
  await pageP.locator("#code").focus();
  await pageP.waitForTimeout(1200);
  expect(cdnP).toEqual([]);
  await ctxP.close();
});

test("loader: the Run button shows progress and seconds; the card stays hidden", async ({ browser }) => {
  const ctx = await browser.newContext({ ...DESKTOP, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await expect(page.locator("#run .run-label")).toHaveText("▶ Run");
  const t0 = Date.now();
  await page.locator("#run").click();
  await expect(page.locator("#run")).toHaveClass(/loading/);
  await expect(page.locator("#run .run-label")).toHaveText(/^\d+ s so far$/);
  await expect(page.locator("#loader")).toBeHidden();
  const samples = [];
  let shot = false;
  while (!(await page.evaluate(() => document.documentElement.dataset.live === "1")) && Date.now() - t0 < LIVE_MS) {
    const s = await page.evaluate(() => ({
      p: Number(getComputedStyle(document.querySelector("#run .run-bar")).getPropertyValue("--p") || 0),
      label: document.querySelector("#run .run-label").textContent,
      loaderShown: document.getElementById("loader").checkVisibility(),
    }));
    samples.push(s);
    expect(s.loaderShown).toBe(false);
    if (!shot && s.p > 0.3) {
      await page.locator(".pg-code").screenshot({ path: join(SCREENS, "share-1440-run-loading.png") });
      await page.locator("#run").screenshot({ path: join(SCREENS, "share-run-button-loading.png") });
      shot = true;
    }
    await page.waitForTimeout(150);
  }
  await expect(page.locator("html")).toHaveAttribute("data-live", "1");
  await expect(page.locator("#run .run-label")).toHaveText("▶ Run");
  await expect(page.locator("#run")).not.toHaveClass(/loading/);
  const ps = samples.filter((s) => s.label !== "▶ Run").map((s) => s.p);
  for (let i = 1; i < ps.length; i++) expect(ps[i]).toBeGreaterThanOrEqual(ps[i - 1] - 1e-9); // never goes back
  record("loader_samples", { n: samples.length, first: samples[0], last: samples.at(-1), load_ms: await page.locator("#run").getAttribute("data-load-ms") });
  expect(errors).toEqual([]);
  await ctx.close();
  // A failed start ends the loader too: the label and the button come back.
  const ctxF = await browser.newContext({ ...DESKTOP, serviceWorkers: "block" });
  await ctxF.route(/cdn\.jsdelivr\.net/, (r) => r.abort());
  const pf = await ctxF.newPage();
  await pf.goto(PATH);
  await pf.locator("#run").click();
  await expect(pf.locator("#run-state")).toHaveAttribute("data-state", "failed", { timeout: 60000 });
  await expect(pf.locator("#run")).not.toHaveClass(/loading/);
  await expect(pf.locator("#run .run-label")).toHaveText("▶ Run");
  await ctxF.close();
});

test("strip: one tab stop, arrows move and open, the open thumbnail is scrolled into view", async ({ browser }) => {
  const ctx = await stalled(browser, DESKTOP);
  const page = await ctx.newPage();
  await page.goto(PATH);
  expect(await page.$$eval("#pg-pattern .thumb", (ts) => ts.filter((t) => t.tabIndex === 0).length)).toBe(1);
  await expect(page.locator("#pg-pattern")).toHaveAttribute("role", "toolbar");
  await page.locator(`#pg-pattern [data-group="${GROUPS[0]}"]`).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(`#pg-pattern [data-group="${GROUPS[1]}"]`)).toBeFocused();
  await expect(page.locator(`#pg-pattern [data-group="${GROUPS[1]}"]`)).toHaveAttribute("aria-pressed", "true");
  // End: the last thumbnail of the shelf on show (the atlas; the patterns are on "everyday").
  await page.keyboard.press("End");
  const ATLAS = PLAYABLE.filter((e) => e.kind === "plate").map(groupOf);
  const last = page.locator(`#pg-pattern [data-group="${ATLAS.at(-1)}"]`);
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(600); // smooth scroll
  const inView = await page.evaluate(() => {
    const s = document.getElementById("pg-pattern").getBoundingClientRect();
    const t = document.querySelector('#pg-pattern [aria-pressed="true"]').getBoundingClientRect();
    return t.left >= s.left - 1 && t.right <= s.right + 1;
  });
  expect(inView).toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(0); // the page itself never moves
  // The chart cross-fades between charts (app.js's ghost image).
  await page.keyboard.press("Home");
  await expect.poll(() => page.$eval("#playground img.ghost", (g) => g.classList.contains("fading") || !g.hidden)).toBe(true);
  // Tab leaves the strip in one step.
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement.closest("#pg-pattern"))).toBe(false);
  await ctx.close();
});

test("service worker: registers after live, caches Pyodide, warm start, offline", async ({ browser }) => {
  // Warm start without a service worker (HTTP cache only).
  const ctxA = await browser.newContext({ ...DESKTOP, serviceWorkers: "block" });
  const a = await ctxA.newPage();
  let t = Date.now();
  await a.goto(PATH);
  await goLive(a);
  const coldMs = Date.now() - t;
  await a.reload();
  t = Date.now();
  await goLive(a);
  const warmHttpMs = Date.now() - t;
  await ctxA.close();

  // With the service worker.
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await goLive(page);
  await expect.poll(() => page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return !!(r && r.active && r.active.state === "activated" && navigator.serviceWorker.controller);
  }), { timeout: 60000 }).toBe(true);
  const keys = await page.evaluate(async () => {
    const out = {};
    for (const name of await caches.keys()) out[name] = (await (await caches.open(name)).keys()).map((r) => r.url);
    return out;
  });
  const pyCache = Object.keys(keys).find((k) => k.startsWith("mpl-demo-py-"));
  const pageCache = Object.keys(keys).find((k) => k.startsWith("mpl-demo-page-"));
  expect(pyCache).toBe(`mpl-demo-py-${manifest.pyodide}`);
  expect(pageCache).toBe(`mpl-demo-page-${manifest.build_id}`);
  const installStats = await page.evaluate(() => new Promise((res) => {
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.type === "sw-stats") res(e.data); }, { once: true });
    navigator.serviceWorker.controller.postMessage("stats");
  }));
  record("sw_install_wire", installStats); // the precache's CDN fetches: bytes on the wire vs decoded
  const cdnCached = keys[pyCache].map((u) => u.split("/").pop()).sort();
  record("sw_cached", { py: cdnCached, page_files: keys[pageCache].length });
  for (const f of ["pyodide.js", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]) expect(cdnCached).toContain(f);
  expect(cdnCached.some((f) => f.startsWith("matplotlib-"))).toBe(true);
  expect(cdnCached.some((f) => f.startsWith("pandas-"))).toBe(true);

  await page.reload();
  const stats = () => page.evaluate(() => new Promise((res) => {
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.type === "sw-stats") res(e.data); }, { once: true });
    navigator.serviceWorker.controller.postMessage("stats");
  }));
  t = Date.now();
  await goLive(page);
  const warmSwMs = Date.now() - t;
  const warmStats = await stats();

  // Offline: the page, Python and a run, all from the caches.
  await ctx.setOffline(true);
  await page.reload();
  t = Date.now();
  await goLive(page);
  const offlineMs = Date.now() - t;
  const offStats = await stats();
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", /ready|ok/);
  expect(await page.$eval("#out-img", (i) => i.src.startsWith("blob:"))).toBe(true);
  await page.screenshot({ path: join(SCREENS, "share-1440-offline-live.png") });
  // Your own data offline: owndata.js's templates (py/own/*) come from the page cache too.
  const own = Object.keys(manifest.files).filter((f) => f.startsWith("py/own/"));
  expect(own.length).toBeGreaterThan(0);
  expect(keys[pageCache].filter((u) => u.includes("/py/own/")).length).toBe(own.length);
  const offOwn = await page.evaluate(async () => {
    const drawn = new Promise((res) => {
      const offs = [];
      const done = (x) => { offs.forEach((f) => f()); res(x); };
      offs.push(window.Playground.on("result", (r) => { if (r.script === "skill") done({ ok: true, counts: r.counts }); }));
      offs.push(window.Playground.on("error", (r) => { if (r.script === "skill") done({ ok: false, error: r.error.message }); }));
    });
    await window.OwnData.useText("fruit,kg\napple,3\nbanana,5\ncherry,1.5\n", "tiny.csv");
    return drawn;
  });
  expect(offOwn.ok, offOwn.error).toBe(true);
  expect(offOwn.counts.ERROR).toBe(0);
  await ctx.setOffline(false);
  record("sw_timings_ms", { cold: coldMs, warm_http_cache_only: warmHttpMs, warm_service_worker: warmSwMs, offline_service_worker: offlineMs, warm_stats: warmStats, offline_stats: offStats });
  expect(offStats.fail).toBe(0);
  expect(errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e))).toEqual([]);
  await ctx.close();
});

// Plates offline. The service worker keeps a plate's picture and data once they were
// used online (not precached: 29 pictures and their data are 12.9 MB); scipy is kept once a
// plate loaded it. A plate never opened online fails offline, quietly, and says so.
test("service worker: plates visited online draw offline (scipy too); an unvisited one says so", async ({ browser }) => {
  test.setTimeout(600000);
  const plates = manifest.entries.filter((e) => e.kind === "plate");
  const pause = plates.find((e) => e.id === "winter-sky");
  const sci = plates.find((e) => e.id === "ship-tracks");
  const never = plates.find((e) => e.id === "quake-globe");
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await goLive(page);
  await expect.poll(() => page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return !!(r && r.active && r.active.state === "activated" && navigator.serviceWorker.controller);
  }), { timeout: 120000 }).toBe(true);
  const drawn = (p, id, ms = 240000) => p.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id, id, { timeout: ms });
  for (const e of [pause, sci]) {
    await page.evaluate((id) => window.Playground.selectEntry(id), e.id);
    if (e.live === "run") await page.locator("#run").click();
    await drawn(page, e.id);
  }
  // The first Python worker started before the service worker: the page told it what
  // the draws used (sw.js "keep"), so the plates' data and scipy are in its caches.
  const want = [first, pause, sci].flatMap((e) => e.data_files.map((f) => f.url));
  await expect.poll(() => page.evaluate(async (want) => {
    const names = await caches.keys();
    const page = await caches.open(names.find((n) => n.startsWith("mpl-demo-page-")));
    const py = await caches.open(names.find((n) => n.startsWith("mpl-demo-py-")));
    const have = await Promise.all(want.map((u) => page.match(new URL(u, location.href).href)));
    const sci = (await py.keys()).some((r) => /\/scipy-[^/]*\.whl$/.test(r.url));
    return have.every(Boolean) && sci;
  }, want), { timeout: 120000 }).toBe(true);
  await ctx.setOffline(true);
  await page.reload();
  await goLive(page); // the reload reopens ship-tracks (session keep); Run draws it
  await drawn(page, sci.id);
  for (const e of [first, pause, sci]) {
    await page.evaluate((id) => window.Playground.selectEntry(id), e.id);
    if (e.live === "run") await page.locator("#run").click();
    await drawn(page, e.id);
    expect(await page.evaluate(() => window.__demo.last.counts)).toEqual(e.variants.skill.counts);
  }
  await page.evaluate((id) => window.Playground.selectEntry(id), never.id);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "error", { timeout: 60000 });
  await expect(page.locator("#err-head")).toContainText("Offline");
  await page.screenshot({ path: join(SCREENS, "share-1440-offline-unvisited.png") });
  await ctx.setOffline(false);
  expect(errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|Failed to fetch/.test(e))).toEqual([]);
  await ctx.close();
});

test("service worker: a new build replaces the old one (page cache swapped, Pyodide cache kept)", async ({ browser }) => {
  // Two builds behind one URL: A is the build under test, B a copy with another build id
  // and a marked share.js. The server's folder is a symlink flipped from A to B.
  const root = mkdtempSync(join(tmpdir(), "share-flip-"));
  cpSync(join(OUT, "matplotlib-demo"), join(root, "A"), { recursive: true });
  cpSync(join(OUT, "matplotlib-demo"), join(root, "B"), { recursive: true });
  // B is a whole build as build.py would make it: share.js's hash in its manifest, the
  // page's blank form hashed, the manifest's own digest in the page (sw.js trust).
  const B = "flip-B";
  const sha = (x) => createHash("sha256").update(x).digest("hex");
  const bShare = readFileSync(join(root, "B", "share.js"), "utf8") + "\n// flip-B\n";
  writeFileSync(join(root, "B", "share.js"), bShare);
  const bIndex = join(root, "B", "index.html");
  const blank = readFileSync(bIndex, "utf8").replace(/<meta name="build-id" content="[^"]+">/, `<meta name="build-id" content="${B}">`)
    .replace(/<meta name="files-digest" content="[0-9a-f]*">/, '<meta name="files-digest" content="">');
  const bMan = join(root, "B", "manifest.json");
  const m = JSON.parse(readFileSync(bMan, "utf8"));
  m.build_id = B;
  m.files["share.js"] = sha(bShare);
  m.files["index.html"] = sha(blank);
  const manBytes = JSON.stringify(m, null, 1) + "\n";
  writeFileSync(bMan, manBytes);
  writeFileSync(bIndex, blank.replace('<meta name="files-digest" content="">', `<meta name="files-digest" content="${sha(manBytes)}">`));
  // http.server's Last-Modified has one-second steps: date B's edits later, as a deploy would be.
  const later = new Date(Date.now() + 60000);
  for (const f of ["index.html", "manifest.json", "share.js"]) utimesSync(join(root, "B", f), later, later);
  mkdirSync(join(root, "site"));
  const link = join(root, "site", "matplotlib-demo");
  symlinkSync(join(root, "A"), link);
  const port = Number(process.env.DEMO_PORT || 8772) + 1; // beside the main server
  const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", join(root, "site")], { stdio: "ignore" });
  const url = `http://127.0.0.1:${port}/matplotlib-demo/`;
  try {
    await expect.poll(async () => { try { return (await fetch(url)).status; } catch { return 0; } }).toBe(200);
    const ctx = await browser.newContext(DESKTOP);
    const page = await ctx.newPage();
    const cacheNames = () => page.evaluate(() => caches.keys());
    await page.goto(url);
    await goLive(page);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 60000 }).toBe(true);
    await expect.poll(cacheNames).toContain(`mpl-demo-page-${manifest.build_id}`);

    unlinkSync(link);
    symlinkSync(join(root, "B"), link);
    await page.reload();
    expect(await page.getAttribute('meta[name="build-id"]', "content")).toBe(B);
    expect(await page.evaluate(() => fetch("share.js").then((r) => r.text()))).toContain("// flip-B");
    await expect.poll(() => page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return r && r.active ? new URL(r.active.scriptURL).searchParams.get("b") : null;
    }), { timeout: 60000 }).toBe(B);
    await expect.poll(cacheNames, { timeout: 30000 }).not.toContain(`mpl-demo-page-${manifest.build_id}`);
    const names = await cacheNames();
    expect(names).toContain(`mpl-demo-page-${B}`);
    // B's worker trusts B's manifest: its share.js is stored, verified.
    await expect.poll(() => page.evaluate(async (n) => { const r = await (await caches.open(n)).match(new URL("share.js", location.href).href); return r ? (await r.text()).includes("// flip-B") : false; }, `mpl-demo-page-${B}`), { timeout: 30000 }).toBe(true);
    expect(names).toContain(`mpl-demo-py-${manifest.pyodide}`);
    await page.reload();
    expect(await page.evaluate(() => fetch("share.js").then((r) => r.text()))).toContain("// flip-B");
    record("sw_flip", { caches: names });
    await ctx.close();
  } finally {
    srv.kill();
    rmSync(root, { recursive: true, force: true });
  }
});

test("words, axe and screenshots with the share link, 1440 live and 390 static", async ({ browser }) => {
  const ctx = await browser.newContext({ ...DESKTOP, serviceWorkers: "block" });
  const page = await ctx.newPage();
  await page.goto(PATH);
  await goLive(page);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ready");
  const words = await visibleWords(page);
  record("words_1440_live", { count: words.length, words: words.join(" ") });
  expect(words.length).toBeLessThan(WORD_LIMIT);
  expect(await axeRun(page)).toEqual([]);
  await page.screenshot({ path: join(SCREENS, "share-1440-live.png") });
  await page.locator(".out-row").screenshot({ path: join(SCREENS, "share-1440-out-row.png") });
  await ctx.close();

  const ctxP = await stalled(browser, PHONE);
  const p = await ctxP.newPage();
  await p.goto(PATH);
  await p.waitForTimeout(800);
  const wordsP = await visibleWords(p);
  record("words_390", wordsP.length);
  expect(wordsP.length).toBeLessThan(WORD_LIMIT);
  expect(await axeRun(p)).toEqual([]);
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await p.screenshot({ path: join(SCREENS, "share-390-static.png") });
  await p.locator(".out-row").scrollIntoViewIfNeeded();
  await p.screenshot({ path: join(SCREENS, "share-390-out-row.png") });
  await ctxP.close();
});
