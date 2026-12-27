// Cross-engine pass (not a gate): the page in Firefox and WebKit at 1440x900 and at a
// phone size, Chromium at the same sizes as the control. Run with
// playwright.cross.config.mjs (it serves nothing: start a server and set BASE_URL).
// Each check is its own test, so one failure does not hide the rest. Facts (timings, what
// the engine emulates, geometry) and screenshots go to CROSS_OUT.
import { blogRoot } from "./blog-root.mjs";
import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SHIP = join(DEMO, "dist", "matplotlib-demo");
const OUT = process.env.CROSS_OUT || join(DEMO, ".cache", "cross");
mkdirSync(join(OUT, "facts"), { recursive: true });
const manifest = JSON.parse(readFileSync(join(SHIP, "manifest.json"), "utf8"));
const PATH = "/matplotlib-demo/";
const LIVE_MS = 180000;
const PLAYABLE = manifest.entries.filter((e) => e.playground !== false);
const PLATES = PLAYABLE.filter((e) => e.kind === "plate");
const opening = manifest.entries.find((e) => e.featured);
// The pattern these checks edit: P1-femto (its title, figsize, labelsize and fontsize
// literals). It opened the Everyday shelf until the pre-publish sweep; P3-temp does now.
const hero = manifest.entries.find((e) => e.id === "P1-femto");
const groupOf = (e) => e.group || e.pattern_file.replace(/\.md$/, "");
const relief = PLATES.find((e) => e.id === "relief-map");
const CSV = "fruit,kg\napple,3\nbanana,5\ncherry,1.5\ndate,4\n";
const TITLE = "Loss Function Usage Across FEMTO Experiments";

const info = () => test.info();
const proj = () => info().project.name;
const isPhone = () => /phone/.test(proj());
const isWebKit = () => /^webkit/.test(proj());
const slug = (s) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60).toLowerCase();
const facts = {};
function record(k, v) {
  facts[k] = v;
  writeFileSync(join(OUT, "facts", `${proj()}--${slug(info().title)}.json`), JSON.stringify(facts, null, 1));
}
// Options for a second context of the same project.
function ctxOpts(extra = {}) {
  const { browserName, defaultBrowserType, ...rest } = info().project.use; // eslint-disable-line no-unused-vars
  return { ...rest, ...extra };
}

// Console errors, page errors, worker errors and CSP refusals (the event, in page and
// worker, and the console line). A screenshot in WebKit is taken only after reading the
// refusals: Playwright's caret-hiding <style> is itself refused there.
async function watch(page) {
  const w = { errors: [], csp: [], cspConsole: [] };
  await page.context().addInitScript(() => {
    window.__cspEvents = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__cspEvents.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`));
  });
  page.on("console", (m) => {
    const t = m.text();
    if (/Content Security Policy|Content-Security-Policy/i.test(t)) w.cspConsole.push(t);
    else if (m.type() === "error" && !blogRoot(m)) w.errors.push(t);
  });
  page.on("pageerror", (e) => w.errors.push(`pageerror: ${e}`));
  page.on("worker", (wk) => wk.on("console", (m) => {
    const t = m.text();
    if (/Content Security Policy/i.test(t)) w.cspConsole.push(`worker: ${t}`);
    else if (m.type() === "error") w.errors.push(`worker: ${t}`);
  }));
  w.events = async () => page.evaluate(() => window.__cspEvents || []).catch(() => []);
  return w;
}
// Offline and stalled-CDN noise is not a page error.
const realErrors = (errs) => errs.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|NetworkError|net::|offline|Load failed|WebKit encountered an internal error/i.test(e));
// A refusal of an inline <style> that appears during page.screenshot() in WebKit is
// Playwright's own injected style (seen with no page action between), not the page's.
async function shot(page, w, name, opts = {}) {
  const n0 = w ? (await w.events()).length : 0;
  await page.screenshot({ path: join(OUT, `${proj()}-${name}.png`), caret: "initial", ...opts });
  if (w && isWebKit()) {
    const ev = await w.events();
    w.artefacts = [...(w.artefacts || []), ...ev.slice(n0).map((e, k) => (/^style-src-elem inline/.test(e) ? n0 + k : -1)).filter((k) => k >= 0)];
  }
}
async function finish(page, w) {
  const all = await w.events();
  const ev = all.filter((e, k) => !(w.artefacts || []).includes(k));
  record("console_errors", w.errors);
  record("csp_screenshot_artefacts", (w.artefacts || []).length);
  record("csp_events", ev);
  record("csp_console", w.cspConsole);
  expect.soft(realErrors(w.errors), "console errors").toEqual([]);
  expect.soft(ev, "CSP refusals").toEqual([]);
}
const stallCdn = (page) => page.route(/cdn\.jsdelivr\.net/, () => {});
const press = async (loc) => (isPhone() ? loc.tap() : loc.click());
const live = (page, ms = LIVE_MS) => page.waitForFunction(() => document.documentElement.dataset.live === "1", null, { timeout: ms });
async function goLive(page) {
  const t = Date.now();
  await press(page.locator("#run"));
  await live(page);
  return Date.now() - t;
}
const settled = (page) => page.waitForFunction(() => {
  const s = document.getElementById("run-state").dataset.state;
  return s && !/^(running|loading)$/.test(s) && !document.getElementById("out").classList.contains("running");
}, null, { timeout: 180000 });
const doneRun = (page) => page.waitForFunction(() => /^(ok|error|restarted)$/.test(document.querySelector("#run-state").dataset.state || ""), null, { timeout: 180000 });
async function runAndWait(page, trigger) {
  await page.evaluate(() => { delete document.querySelector("#run-state").dataset.state; });
  await trigger();
  await doneRun(page);
}
async function onResult(page) {
  await page.evaluate(() => {
    window.__ev = [];
    window.Playground.on("result", (r) => window.__ev.push({ entry: r.entry, script: r.script, checked: r.checked, counts: r.counts }));
    window.Playground.on("error", (r) => window.__ev.push({ entry: r.entry, script: r.script, error: r.error && r.error.message }));
  });
}
const shelfOf = (g) => (PLATES.some((e) => groupOf(e) === g) ? "atlas" : "everyday");
async function pick(page, g) {
  const t = page.locator(`#pg-pattern [data-group="${g}"]`);
  if (!(await t.isVisible())) await press(page.locator(`.shelf label:has(input[value="${shelfOf(g)}"])`));
  await t.scrollIntoViewIfNeeded();
  await press(t);
  await expect(t).toHaveAttribute("aria-pressed", "true");
}
async function toHero(page) {
  await pick(page, groupOf(hero));
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(hero.id);
  await expect(page.locator("#code")).toHaveValue(/sns\.set_theme/);
}
// The centre of a handle span (text `tok`) on the first editor line holding `lineText`.
async function settleScroll(page) {
  await page.waitForFunction(() => new Promise((res) => {
    let last = scrollY, same = 0;
    const tick = () => { if (scrollY === last) same++; else { same = 0; last = scrollY; } if (same >= 6) res(true); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }), null, { timeout: 10000 });
}
async function handleAt(page, lineText, tok) {
  await page.locator("#code").scrollIntoViewIfNeeded();
  await settleScroll(page);
  await page.evaluate((lineText) => {
    const ta = document.querySelector("#code");
    const lns = [...document.querySelectorAll("#hl .ln")];
    const k = lns.findIndex((l) => l.textContent.includes(lineText));
    const lh = parseFloat(getComputedStyle(ta).lineHeight);
    ta.scrollTop = Math.max(0, k * lh - ta.clientHeight / 3);
    ta.scrollLeft = 0;
  }, lineText);
  await page.waitForTimeout(150);
  await settleScroll(page);
  return page.evaluate(([lineText, tok]) => {
    const ta = document.querySelector("#code");
    const ln = [...document.querySelectorAll("#hl .ln")].find((l) => l.textContent.includes(lineText));
    const sp = ln && [...ln.querySelectorAll(".sc")].find((x) => x.textContent === tok);
    if (!sp) return null;
    const box = document.querySelector("#hl").getBoundingClientRect();
    let r = sp.getBoundingClientRect();
    if (r.right > box.right - 16) { ta.scrollLeft = r.left - box.left - box.width / 2; ta.dispatchEvent(new Event("scroll")); r = sp.getBoundingClientRect(); }
    const k = [...document.querySelectorAll("#hl .ln")].indexOf(ln);
    const off = k === 0 ? 0 : ta.value.split("\n").slice(0, k).join("\n").length + 1;
    const rg = document.createRange(); rg.setStart(ln, 0); rg.setEndBefore(sp);
    const col = rg.toString().length;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, start: off + col, end: off + col + tok.length };
  }, [lineText, tok]);
}
const lineWith = (code, s) => code.split("\n").find((l) => l.includes(s));

// ------------------------------------------------------------------------------ static
test("first paint, layout and what the engine emulates", async ({ page }) => {
  const w = await watch(page);
  await stallCdn(page);
  const t0 = Date.now();
  await page.goto(PATH);
  await expect.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);
  record("first_paint_ms", Date.now() - t0);
  const env = await page.evaluate(() => {
    const mq = (q) => matchMedia(q).matches;
    const probe = (h) => { const d = document.createElement("div"); d.style.setProperty("height", h); d.style.setProperty("position", "absolute"); document.body.append(d); const v = d.getBoundingClientRect().height; d.remove(); return v; };
    return {
      ua: navigator.userAgent, innerWidth, innerHeight, dpr: devicePixelRatio,
      hoverNoneCoarse: mq("(hover: none) and (pointer: coarse)"), narrow: mq("(max-width: 599px)"), oneColumn: mq("(max-width: 899px)"),
      reducedMotion: mq("(prefers-reduced-motion: reduce)"), eager: window.Playground.eager(),
      svh: probe("100svh"), dvh: probe("100dvh"), lvh: probe("100lvh"), vh: probe("100vh"),
      serviceWorker: "serviceWorker" in navigator, deflateRaw: (() => { try { new CompressionStream("deflate-raw"); return true; } catch (e) { return String(e); } })(),
      showPicker: typeof HTMLInputElement.prototype.showPicker, has: CSS.supports("selector(:has(a))"),
      backdrop: CSS.supports("backdrop-filter: blur(1px)"), webkitBackdrop: CSS.supports("-webkit-backdrop-filter: blur(1px)"),
      requestIdleCallback: typeof window.requestIdleCallback, dialog: typeof HTMLDialogElement, clipboard: !!(navigator.clipboard && navigator.clipboard.writeText),
      codeFontPx: parseFloat(getComputedStyle(document.querySelector("#code")).fontSize),
      fonts: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family),
      scrollWidth: document.documentElement.scrollWidth,
      matteH: document.querySelector(".pg-matte") && document.querySelector(".pg-matte").getBoundingClientRect().height,
    };
  });
  record("env", env);
  const rects = await page.evaluate(() => Object.fromEntries(["#top-h", "#pg-pattern", ".shelf", "#out-img", ".pg-matte", "#editor", "#code", ".code-foot", ".out-row", "#run", ".presets", ".pg-use"].map((s) => {
    const el = document.querySelector(s); if (!el) return [s, null];
    const r = el.getBoundingClientRect(); return [s, { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }];
  })));
  record("rects", rects);
  const vh = page.viewportSize().height, vw = page.viewportSize().width;
  expect.soft(env.scrollWidth, "no sideways page scroll").toBeLessThanOrEqual(vw);
  expect.soft(rects["#top-h"].y).toBeGreaterThanOrEqual(0);
  expect.soft(rects["#out-img"].y + 100, "chart starts in the first screen").toBeLessThan(vh);
  // The two editor layers share their metrics: the textarea and the highlight.
  const layers = await page.evaluate(() => {
    const a = getComputedStyle(document.querySelector("#code")), b = getComputedStyle(document.querySelector("#hl"));
    const ka = ["fontFamily", "fontSize", "lineHeight", "letterSpacing", "tabSize", "paddingTop", "paddingLeft", "whiteSpace"];
    return { diff: ka.filter((k) => a[k] !== b[k]).map((k) => `${k}: ${a[k]} vs ${b[k]}`), taScroll: document.querySelector("#code").scrollHeight, hlScroll: document.querySelector("#hl").scrollHeight };
  });
  record("editor_layers", layers);
  expect.soft(layers.diff, "textarea and highlight metrics").toEqual([]);
  expect.soft(Math.abs(layers.taScroll - layers.hlScroll), "layers same height").toBeLessThanOrEqual(2);
  await expect.soft(page.locator("#run-state")).toHaveText(env.eager ? "Pointing at the code loads Python · 28 MB" : "Run loads Python · 28 MB");
  await shot(page, w, "first");
  await shot(page, w, "first-full", { fullPage: true });
  await finish(page, w);
});

test("editor: a press lands on the character under it (textarea over highlight)", async ({ page }) => {
  const w = await watch(page);
  await stallCdn(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await toHero(page);
  const out = [];
  for (const [line, tok] of [["figsize=(7", "7"], ["fontsize=10.5", "10.5"], ['weight="semibold", pad=26', "26"]]) {
    const h = await handleAt(page, line, tok);
    expect(h, `${tok} handle`).not.toBeNull();
    if (isPhone()) await page.touchscreen.tap(h.x, h.y); else await page.mouse.click(h.x, h.y);
    const sel = await page.evaluate(() => document.querySelector("#code").selectionStart);
    const text = await page.evaluate(([a, b]) => document.querySelector("#code").value.slice(a, b), [sel - 3, sel + 3]);
    out.push({ tok, sel, around: text, want: [h.start, h.end] });
    expect.soft(sel >= h.start - 1 && sel <= h.end + 1, `caret at ${tok}: got "${text}"`).toBe(true);
  }
  record("caret_hits", out);
  expect.soft(await page.evaluate(() => document.querySelector("#code").value.includes("figsize=(7"))).toBe(true);
  await finish(page, w);
});

test("shelves and several plates, before Python", async ({ page }) => {
  const w = await watch(page);
  await stallCdn(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await expect(page.locator('.shelf input[value="atlas"]')).toBeChecked();
  const shown = () => page.$$eval("#pg-pattern .thumb", (ts) => ts.filter((t) => t.getClientRects().length).map((t) => t.dataset.group));
  const atlasGroups = await shown();
  expect.soft(atlasGroups.length).toBe(PLATES.length);
  await press(page.locator('.shelf label:has(input[value="everyday"])'));
  await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "everyday");
  await expect.soft.poll(async () => (await shown()).filter((g) => shelfOf(g) !== "everyday"), { timeout: 3000 }).toEqual([]);
  record("everyday_shown", await shown());
  await press(page.locator('.shelf label:has(input[value="atlas"])'));
  await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "atlas");
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(opening.id);
  const opened = [];
  for (const id of ["ridgeline", "quake-globe", "climate-poster", "relief-map", "spark-table"]) {
    const e = PLATES.find((x) => x.id === id);
    if (!e) continue;
    await pick(page, groupOf(e));
    await expect.soft(page.locator("#out-img")).toHaveAttribute("src", e.variants.skill.prerender);
    await expect.soft.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);
    await expect.soft(page.locator("#tab-skill")).toHaveText(`${e.id}.py`);
    opened.push(id);
  }
  record("opened", opened);
  await shot(page, w, "plate-spark-table");
  await expect.soft.poll(() => page.$$eval("#pg-pattern img:not([loading=lazy])", (imgs) => imgs.every((i) => i.complete && i.naturalWidth > 0))).toBe(true);
  expect.soft(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBeUndefined();
  await finish(page, w);
});

// ------------------------------------------------------------------------------ Python
test("first Run starts Python and the default plate draws live (timed)", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await onResult(page);
  const t0 = Date.now();
  await press(page.locator("#run"));
  await live(page);
  const liveMs = Date.now() - t0;
  await page.waitForFunction((id) => window.__demo.last && window.__demo.last.entry === id, opening.id, { timeout: 60000 });
  const drawnMs = Date.now() - t0;
  const last = await page.evaluate(() => window.__demo.last);
  record("timing", { run_to_live_ms: liveMs, run_to_first_draw_ms: drawnMs });
  record("versions", await page.evaluate(() => ({ ...window.__demo.versions, pyodide: window.__demo.pyodide })));
  expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBe("run");
  expect.soft(last.counts).toEqual(opening.variants.skill.counts);
  expect.soft(last.size_px).toEqual(opening.png.size_px);
  expect.soft(await page.$eval("#out-img", (i) => i.src.startsWith("blob:") && i.naturalWidth > 0)).toBe(true);
  await expect.soft(page.locator("#check-count")).toHaveText("✓ clean");
  await expect.soft(page.locator("#timing")).toHaveText(/^live · \d+ ms$/);
  await page.waitForTimeout(500);
  await shot(page, w, "live");
  await finish(page, w);
});

test("live typing redraws without Run", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await toHero(page);
  await goLive(page);
  await settled(page);
  const code = page.locator("#code");
  const at = (await code.inputValue()).indexOf(TITLE) + TITLE.length;
  await code.evaluate((t, p) => { t.focus(); t.setSelectionRange(p, p); }, at);
  const t0 = Date.now();
  await page.keyboard.type(" typed");
  await expect(page.locator("#out-img")).toHaveAttribute("alt", /Experiments typed/, { timeout: 30000 });
  record("typing_to_redraw_ms", Date.now() - t0);
  await expect.soft(page.locator("#run-state")).toHaveAttribute("data-state", "ok");
  // A half-typed edit is quiet, then named.
  await page.keyboard.press("Control+End");
  if (isWebKit() && !isPhone()) await page.keyboard.press("Meta+ArrowDown");
  await page.keyboard.type('\nax.set_title("half');
  await expect.soft(page.locator("#run-state")).toHaveAttribute("data-state", "pending", { timeout: 10000 });
  await expect.soft(page.locator("#run-state")).toHaveAttribute("data-state", "error", { timeout: 8000 });
  await expect.soft(page.locator("#err-head")).toContainText("SyntaxError");
  await finish(page, w);
});

test("a Try chip: starts Python, draws, its hint shows", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await onResult(page);
  const pr = opening.presets[0];
  const chip = page.locator(`.preset[data-preset="${pr.id}"]`);
  await chip.scrollIntoViewIfNeeded();
  const t0 = Date.now();
  await press(chip);
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  expect.soft(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBe("preset");
  await page.waitForFunction((id) => window.__ev.some((x) => x.entry === id && x.script === "skill"), opening.id, { timeout: LIVE_MS });
  record("chip_cold_to_draw_ms", Date.now() - t0);
  const ev = await page.evaluate(() => window.__ev.filter((x) => x.script === "skill").slice(-1)[0]);
  expect.soft(ev.error, "chip draw error").toBeUndefined();
  expect.soft(ev.counts).toEqual(pr.counts);
  await settled(page);
  await expect.soft(page.locator("#run-state.hint")).toHaveText(pr.hint);
  await page.waitForTimeout(400);
  await shot(page, w, "chip");
  await finish(page, w);
});

test("scrub: a mouse drag scrubs (desktop); a touch drag does not (phone)", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await toHero(page);
  const code = page.locator("#code");
  const original = await code.inputValue();
  if (!isPhone()) {
    // Intent first, with the pointer on the gutter: Python starts loading and the run line
    // changes; then the handle is measured and dragged at once (measured before the run
    // line settled, the press could land beside the number).
    const gut = await page.locator("#gutter").boundingBox();
    await page.mouse.move(gut.x + gut.width / 2, gut.y + 40);
    await page.locator("#code").hover({ position: { x: 4, y: 40 } });
    await expect.soft(page.locator("html")).toHaveAttribute("data-py-start", "intent", { timeout: 3000 });
    await page.waitForTimeout(600);
    let h = await handleAt(page, "figsize=(7", "7");
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(h.x + (15 * k) / 6, h.y);
    await page.mouse.up();
    expect.soft(lineWith(await code.inputValue(), "figsize=(")).toContain("figsize=(10, 0.55");
    await live(page);
    await settled(page);
    const wide = await page.evaluate(() => window.__demo.results.skill && window.__demo.results.skill.size_px);
    expect.soft(wide && wide[0], "the live start drew the scrubbed code").toBeGreaterThan(hero.variants.skill.size_px[0] + 300);
    await code.press("ControlOrMeta+z");
    await expect.soft(code).toHaveValue(original);
    // Alt+Up steps the number at the caret.
    const p = original.indexOf("labelsize=11") + "labelsize=1".length;
    await code.evaluate((t, p) => { t.focus(); t.setSelectionRange(p, p); }, p);
    await code.press("Alt+ArrowUp");
    expect.soft(lineWith(await code.inputValue(), "labelsize="), "Alt+Up steps the number").toContain("labelsize=12");
    await code.press("ControlOrMeta+z");
    // A live scrub: the tip follows; Escape restores.
    h = await handleAt(page, "fontsize=10.5", "10.5");
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    for (let k = 1; k <= 12; k++) await page.mouse.move(h.x + k * 5, h.y);
    await expect.soft(page.locator("#scrub-tip")).toHaveText("11.7");
    await expect.soft(page.locator("#hl")).toContainText("fontsize=11.7");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect.soft(page.locator("#hl")).toContainText("fontsize=10.5");
  } else {
    // Synthetic touch pointer events (Playwright has no touch drag): the code path, not iOS.
    const h = await handleAt(page, "figsize=(7", "7");
    await page.evaluate((h) => {
      const ta = document.querySelector("#code");
      const ev = (type, x) => ta.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 7, isPrimary: true, clientX: x, clientY: h.y, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1 }));
      ev("pointerdown", h.x);
      for (let k = 1; k <= 8; k++) ev("pointermove", h.x + k * 10);
      ev("pointerup", h.x + 80);
    }, h);
    await page.waitForTimeout(500);
    expect.soft(await code.inputValue(), "a touch drag edits nothing").toBe(original);
    await expect.soft(page.locator("#scrub-tip")).toBeHidden();
    // A real tap on the code does not start Python on a phone.
    await page.touchscreen.tap(h.x, h.y);
    await page.waitForTimeout(1200);
    expect.soft(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBeUndefined();
  }
  await finish(page, w);
});

test("colour chip opens the native picker and its value lands in the code", async ({ page }) => {
  const w = await watch(page);
  await page.context().addInitScript(() => {
    window.__picker = [];
    const orig = HTMLInputElement.prototype.showPicker;
    HTMLInputElement.prototype.showPicker = function () {
      try { const r = orig.call(this); window.__picker.push({ type: this.type, ok: true }); return r; }
      catch (e) { window.__picker.push({ type: this.type, ok: false, err: `${e.name}: ${e.message}` }); throw e; }
    };
  });
  await stallCdn(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await toHero(page);
  const h = await handleAt(page, "ax.axvline", '"lightgrey"');
  expect(h).not.toBeNull();
  if (isPhone()) await page.touchscreen.tap(h.x, h.y); else await page.mouse.move(h.x, h.y);
  const chipShown = await page.locator("#scrub-chip").isVisible({ timeout: 3000 }).catch(() => false)
    || await expect(page.locator("#scrub-chip")).toBeVisible({ timeout: 3000 }).then(() => true, () => false);
  record("chip_visible", chipShown);
  expect.soft(chipShown, "colour chip shows").toBe(true);
  if (chipShown) {
    await press(page.locator("#scrub-chip"));
    await page.waitForTimeout(500);
    const calls = await page.evaluate(() => window.__picker);
    record("showPicker_calls", calls);
    expect.soft(calls.length, "showPicker called").toBeGreaterThan(0);
    expect.soft(calls.every((c) => c.ok), `showPicker threw: ${JSON.stringify(calls)}`).toBe(true);
    await page.locator("#scrub-color").evaluate((c) => {
      c.value = "#d73027";
      c.dispatchEvent(new Event("input", { bubbles: true }));
      c.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect.soft(lineWith(await page.locator("#code").inputValue(), "axvline")).toContain('color="#d73027"');
    await page.keyboard.press("Escape");
  }
  await finish(page, w);
});

test("Run and Stop on a slow plate (relief-map, scipy)", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await onResult(page);
  await goLive(page);
  await settled(page);
  await pick(page, relief.id);
  await expect(page.locator("#out-img")).toHaveAttribute("src", relief.variants.skill.prerender);
  await press(page.locator("#run"));
  await expect(page.locator("#run .run-label")).toHaveText(/^■ \d+ s$/, { timeout: 60000 });
  await page.waitForTimeout(1500);
  expect.soft(await page.evaluate(() => window.Playground.stoppable())).toBe(true);
  await press(page.locator("#run"));
  await expect.soft(page.locator("#run-state")).toHaveAttribute("data-state", "stopped", { timeout: 120000 });
  await expect.soft(page.locator("#run .run-label")).toHaveText("▶ Run");
  expect.soft(await page.evaluate((id) => window.__ev.filter((x) => x.entry === id).length, relief.id)).toBe(0);
  // After the restart, Run draws it.
  await page.waitForFunction(() => document.documentElement.dataset.live === "1", null, { timeout: LIVE_MS });
  const t0 = Date.now();
  await press(page.locator("#run"));
  await page.waitForFunction((id) => window.__ev.some((x) => x.entry === id), relief.id, { timeout: 240000 });
  record("relief_run_ms_after_restart", Date.now() - t0);
  const ev = await page.evaluate((id) => window.__ev.filter((x) => x.entry === id).slice(-1)[0], relief.id);
  expect.soft(ev.error, "relief draw error").toBeUndefined();
  expect.soft(ev.counts).toEqual(relief.variants.skill.counts);
  await settled(page);
  await shot(page, w, "relief-drawn");
  await finish(page, w);
});

test("proof sheet: pressed cold it starts Python, draws, opens; closes; CSSOM rules apply", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  const btn = page.locator("#dl-proof");
  await btn.scrollIntoViewIfNeeded();
  const t0 = Date.now();
  await press(btn);
  await expect.soft.poll(() => page.evaluate(() => document.documentElement.dataset.pyStart), { timeout: 10000 }).toBe("proof");
  const dlg = page.locator(".proof-dlg");
  await expect(page.locator(".proof-img")).toBeVisible({ timeout: LIVE_MS });
  record("proof_cold_ms", Date.now() - t0);
  expect.soft(await page.locator(".proof-img").evaluate((im) => im.naturalWidth)).toBe(1500);
  await expect.soft(page.locator(".proof-report")).toContainText("Saved size:");
  const css = await page.evaluate(() => {
    const d = document.querySelector(".proof-dlg"); const cs = getComputedStyle(d);
    const rules = [...document.styleSheets].filter((sh) => /site\.css/.test(sh.href || "")).flatMap((sh) => [...sh.cssRules]).filter((r) => /\.proof-dlg/.test(r.selectorText || "")).length;
    const r = d.getBoundingClientRect();
    return { rules, position: cs.position, bg: cs.backgroundColor, rect: [r.left, r.top, r.width, r.height].map(Math.round), styles: document.querySelectorAll("style").length };
  });
  record("proof_css", css);
  expect.soft(css.rules, "proof rules through the CSSOM").toBeGreaterThan(0);
  expect.soft(css.styles).toBe(0);
  if (!isPhone()) {
    const sc = page.locator(".proof-scroll");
    await sc.click({ position: { x: 200, y: 200 } });
    await expect.soft(sc).toHaveClass(/actual/);
    const b = await sc.boundingBox();
    const pan = await page.evaluate(() => { const s = document.querySelector(".proof-scroll"); window.__pdnd = []; for (const t of ["dragstart", "pointercancel"]) s.addEventListener(t, () => window.__pdnd.push(t), true); return [s.scrollLeft, s.scrollTop]; });
    await page.mouse.move(b.x + 300, b.y + 300); await page.mouse.down();
    const moved = await Promise.race([(async () => { for (let k = 1; k <= 8; k++) await page.mouse.move(b.x + 300 - k * 20, b.y + 300 - k * 15); await page.mouse.up(); return "done"; })(), new Promise((r) => setTimeout(() => r("hung"), 15000))]);
    const after = moved === "done" ? await page.evaluate(() => { const s = document.querySelector(".proof-scroll"); return [s.scrollLeft, s.scrollTop]; }) : null;
    record("proof_pan", { moved, before: pan, after, events: moved === "done" ? await page.evaluate(() => window.__pdnd) : null });
    expect.soft(moved === "done" && (after[0] !== pan[0] || after[1] !== pan[1]), "proof sheet: a mouse drag pans the full-size sheet").toBe(true);
    if (moved === "done") { await sc.click({ position: { x: 200, y: 200 } }).catch(() => {}); }
  }
  await page.waitForTimeout(400);
  await shot(page, w, "proof");
  if (isPhone()) await page.locator(".proof-bar .proof-btn[aria-label='Close']").tap();
  else await page.keyboard.press("Escape");
  await expect.soft(dlg).toBeHidden();
  expect.soft(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe("dl-proof");
  await finish(page, w);
});

test("full-size view: opens on its ground, zooms, pans, closes, focus returns", async ({ page }) => {
  const w = await watch(page);
  await stallCdn(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await pick(page, "quake-globe");
  await expect.poll(() => page.$eval("#out-img", (i) => i.complete && i.naturalWidth > 0)).toBe(true);
  const open = page.locator(".full-open");
  await open.scrollIntoViewIfNeeded();
  await press(open);
  const dlg = page.locator(".pg-full");
  await expect(dlg).toBeVisible();
  const vp = page.viewportSize();
  const g = await page.evaluate(() => { const r = document.querySelector(".pg-full").getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });
  record("full_rect", { rect: g, viewport: vp });
  expect.soft(Math.abs(g[2] - vp.width) <= 1 && Math.abs(g[3] - vp.height) <= 1, `dialog fills the viewport: ${g}`).toBe(true);
  expect.soft(await page.$eval(".full-img", (i) => i.src)).toBe(await page.$eval("#out-img", (i) => i.src));
  await press(page.locator(".full-zoom"));
  await expect.soft(page.locator(".full-zoom")).toHaveAttribute("aria-pressed", "true");
  const [zw, nw] = await page.$eval(".full-img", (i) => [i.getBoundingClientRect().width, i.naturalWidth]);
  expect.soft(zw).toBeGreaterThanOrEqual(nw - 1);
  const scroller = await page.evaluate(() => { const s = document.querySelector(".pg-full .full-img").parentElement; const cs = getComputedStyle(s); return { cls: s.className, overflow: cs.overflow, sw: s.scrollWidth, cw: s.clientWidth, l: s.scrollLeft, t: s.scrollTop }; });
  record("scroller", scroller);
  if (!isPhone()) {
    const box = await page.locator(".pg-full").boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const before = await page.evaluate(() => { const s = document.querySelector(".pg-full .full-img").parentElement; window.__dnd = []; for (const t of ["dragstart", "pointercancel"]) s.addEventListener(t, () => window.__dnd.push(t), true); return [s.scrollLeft, s.scrollTop]; });
    await page.mouse.move(cx, cy); await page.mouse.down();
    const moved = await Promise.race([(async () => { for (let k = 1; k <= 8; k++) await page.mouse.move(cx - k * 20, cy - k * 10); await page.mouse.up(); return "done"; })(), new Promise((r) => setTimeout(() => r("hung"), 15000))]);
    if (moved === "hung") { record("pan", { hung: true }); expect(moved, "mouse drag on the zoomed picture hung (native image drag session)").toBe("done"); }
    const after = await page.evaluate(() => { const s = document.querySelector(".pg-full .full-img").parentElement; return [s.scrollLeft, s.scrollTop]; });
    record("pan", { before, after, events: await page.evaluate(() => window.__dnd) });
    expect.soft(after[0] !== before[0] || after[1] !== before[1], "drag pans").toBe(true);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(300);
    const wheel = await page.evaluate(() => document.querySelector(".pg-full .full-img").parentElement.scrollTop);
    expect.soft(wheel, "wheel scrolls").not.toBe(after[1]);
  } else {
    // A tap on the picture fits it again (zoom toggles at that point).
    await page.touchscreen.tap(vp.width / 2, vp.height / 2);
    await expect.soft(page.locator(".full-zoom")).toHaveAttribute("aria-pressed", "false");
    await page.touchscreen.tap(vp.width / 2, vp.height / 2);
    await expect.soft(page.locator(".full-zoom")).toHaveAttribute("aria-pressed", "true");
  }
  await shot(page, w, "full-zoomed");
  await press(page.locator(".full-close"));
  await expect.soft(dlg).toBeHidden();
  expect.soft(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("full-open"))).toBe(true);
  await finish(page, w);
});

test("data tab: an edit to data.csv redraws on Run", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await toHero(page);
  await goLive(page);
  await settled(page);
  await press(page.locator("#tab-data"));
  const code = page.locator("#code");
  await expect(code).toHaveValue(/,/);
  const data = await code.inputValue();
  const first = data.split("\n")[1];
  const src0 = await page.$eval("#out-img", (i) => i.src);
  await code.fill(data.replace(first, first.replace(/,[\d.]+$/, ",99.0")));
  await runAndWait(page, () => press(page.locator("#run")));
  await expect.soft(page.locator("#run-state")).toHaveAttribute("data-state", "ok");
  await expect.soft(page.locator("#out-label")).toHaveText("skill.py");
  await expect.soft(page.locator("#out-img")).toHaveAttribute("alt", /is \d+(\.\d)?x/);
  expect.soft(await page.$eval("#out-img", (i) => i.src), "a new picture").not.toBe(src0);
  await finish(page, w);
});

test("your CSV: dropped, it starts Python and draws; picked with + csv, it maps", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await onResult(page);
  const dtOk = await page.evaluate((csv) => {
    try {
      const dt = new DataTransfer();
      dt.items.add(new File([csv], "fruit.csv", { type: "text/csv" }));
      window.__dt = dt;
      document.body.dispatchEvent(new DragEvent("dragenter", { bubbles: true, dataTransfer: dt }));
      document.body.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
      return { ok: true, files: dt.files.length };
    } catch (e) { return { ok: false, err: String(e) }; }
  }, CSV);
  record("datatransfer", dtOk);
  expect(dtOk.ok, `DataTransfer: ${dtOk.err}`).toBe(true);
  await expect.soft(page.locator(".od-drop")).toBeVisible();
  await page.evaluate(() => document.body.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: window.__dt })));
  await expect(page.locator("html")).toHaveAttribute("data-owndata", "1");
  await expect.soft(page.locator("#od-map")).toBeVisible();
  expect.soft(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBe("owndata");
  await page.waitForFunction(() => window.__ev.some((x) => x.script === "skill"), null, { timeout: LIVE_MS });
  const ev = await page.evaluate(() => window.__ev.filter((x) => x.script === "skill").slice(-1)[0]);
  expect.soft(ev.error, "own data draw").toBeUndefined();
  await settled(page);
  await shot(page, w, "owndata");
  // The picker: a fresh context, no Python, the file chooser.
  const ctx2 = await page.context().browser().newContext(ctxOpts());
  const p2 = await ctx2.newPage();
  await p2.route(/cdn\.jsdelivr\.net/, () => {});
  await p2.goto(PATH);
  await p2.waitForFunction(() => !!window.OwnData);
  await toHero(p2);
  const file = join(OUT, "fruit.csv");
  writeFileSync(file, CSV);
  const [chooser] = await Promise.all([p2.waitForEvent("filechooser"), press(p2.locator("#od-pick"))]);
  await chooser.setFiles(file);
  await expect.soft(p2.locator("html")).toHaveAttribute("data-owndata", "1");
  await expect.soft(p2.locator("#od-map")).toBeVisible();
  await ctx2.close();
  await finish(page, w);
});

test("share link: copy (or the address-bar fallback), open fresh: held until Run, then draws", async ({ page, browser }) => {
  const w = await watch(page);
  await stallCdn(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await toHero(page);
  const code = page.locator("#code");
  const edited = (await code.inputValue()).replace(TITLE, "A title from a link");
  await code.fill(edited);
  const link = page.locator(".share-link");
  await link.scrollIntoViewIfNeeded();
  await press(link);
  await expect(link).toHaveAttribute("data-state", /.+/, { timeout: 5000 }).catch(() => {});
  const res = await page.evaluate(() => { const b = document.querySelector(".share-link"); return { text: b.textContent, state: b.dataset.state || null, url: b.dataset.url || null, hash: location.hash.slice(0, 12) }; });
  record("copy", res);
  expect(res.url, "a link was made").toMatch(/#mpl=1\./);
  expect.soft(/copied|in address bar/.test(res.text), `button says: ${res.text}`).toBe(true);
  if (/address bar/.test(res.text)) expect.soft(res.hash.startsWith("#mpl=1."), res.hash).toBe(true);

  // Fresh context: same chart and code, held; nothing draws until Run.
  const ctx = await browser.newContext(ctxOpts());
  const p2 = await ctx.newPage();
  const w2 = await watch(p2);
  await p2.goto(res.url);
  await p2.waitForFunction(() => !!window.Playground);
  await expect(p2.locator("#code")).toHaveValue(edited);
  await expect.soft(p2.locator("html")).toHaveAttribute("data-link", "edited");
  await expect.soft(p2.locator("#run-state")).toHaveAttribute("data-state", "held");
  expect.soft(p2.url()).not.toContain("#mpl=");
  if (!isPhone()) {
    await p2.locator("#code").hover();
    await p2.locator("#code").focus();
    await live(p2);
    await p2.waitForTimeout(3000);
    expect.soft(await p2.evaluate(() => window.__demo.last || null), "nothing drawn before Run").toBeNull();
    await expect.soft(p2.locator("#run-state")).toHaveAttribute("data-state", "held");
  }
  await press(p2.locator("#run"));
  await expect.soft(p2.locator("#out-img")).toHaveAttribute("alt", /A title from a link/, { timeout: LIVE_MS });
  await finish(p2, w2);
  await ctx.close();
  await finish(page, w);
});

test("share link fallback: a refused clipboard puts the link in the address bar; a reload keeps the edits", async ({ page }) => {
  const w = await watch(page);
  await page.context().addInitScript(() => {
    const no = () => Promise.reject(new DOMException("refused", "NotAllowedError"));
    if (navigator.clipboard) { navigator.clipboard.writeText = no; navigator.clipboard.write = no; }
  });
  await stallCdn(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await toHero(page);
  const code = page.locator("#code");
  const edited = (await code.inputValue()).replace(TITLE, "Kept through a refused clipboard");
  await code.fill(edited);
  await press(page.locator(".share-link"));
  await expect(page.locator(".share-link")).toHaveText(/in address bar/);
  expect.soft(await page.evaluate(() => location.hash.slice(0, 7))).toBe("#mpl=1.");
  await page.reload();
  await page.waitForFunction(() => !!window.Playground);
  await expect.soft(page.locator("#code")).toHaveValue(edited);
  await expect.soft(page.locator("#run-state")).not.toHaveAttribute("data-state", "held");
  await finish(page, w);
});

test("session keep: a reload keeps the edits and the open chart", async ({ page }) => {
  const w = await watch(page);
  await stallCdn(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await toHero(page);
  const code = page.locator("#code");
  const edited = (await code.inputValue()).replace(TITLE, "Kept across a reload");
  await code.fill(edited);
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForFunction(() => !!window.Playground);
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(hero.id);
  await expect.soft(page.locator("#code")).toHaveValue(edited);
  await expect.soft(page.locator("#dirty")).toBeVisible();
  await finish(page, w);
});

test("service worker: registers after live, serves the second load, offline reload draws", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  const cold = await goLive(page);
  await settled(page);
  let reg;
  try {
    await expect.poll(() => page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return !!(r && r.active && r.active.state === "activated" && navigator.serviceWorker.controller);
    }), { timeout: 90000 }).toBe(true);
    reg = true;
  } catch { reg = false; }
  record("sw_registered", reg);
  expect(reg, "service worker active and controlling").toBe(true);
  const keys = await page.evaluate(async () => Object.fromEntries(await Promise.all((await caches.keys()).map(async (n) => [n, (await (await caches.open(n)).keys()).length]))));
  record("caches", keys);
  expect.soft(Object.keys(keys).some((k) => k === `mpl-demo-py-${manifest.pyodide}`)).toBe(true);
  const stats = () => page.evaluate(() => new Promise((res) => {
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.type === "sw-stats") res(e.data); }, { once: true });
    navigator.serviceWorker.controller.postMessage("stats");
    setTimeout(() => res({ timeout: true }), 5000);
  }));
  const fromSw = [];
  page.on("response", (r) => { if (/site\.css|app\.js|pyodide\.asm\.wasm/.test(r.url())) fromSw.push({ u: r.url().split("/").pop(), sw: r.fromServiceWorker() }); });
  await page.reload();
  const warm = await goLive(page);
  record("warm", { cold_ms: cold, warm_sw_ms: warm, stats: await stats(), responses: fromSw });
  // Offline.
  await page.context().setOffline(true);
  let offline = { loaded: false };
  try {
    await page.reload();
    await page.waitForFunction(() => !!window.Playground, null, { timeout: 30000 });
    offline.loaded = true;
    const t = Date.now();
    await press(page.locator("#run"));
    await live(page, 120000);
    await settled(page);
    offline = { ...offline, live_ms: Date.now() - t, state: await page.locator("#run-state").getAttribute("data-state"), blob: await page.$eval("#out-img", (i) => i.src.startsWith("blob:")), stats: await stats() };
  } catch (e) { offline.error = String(e).slice(0, 300); offline.failedText = await page.locator("#failed").textContent().catch(() => null); }
  record("offline", offline);
  await page.context().setOffline(false);
  expect.soft(offline.loaded, "offline reload loads").toBe(true);
  expect.soft(offline.blob, `offline draw: ${offline.error || offline.state}`).toBe(true);
  await finish(page, w);
});

test("error state: named with its line, the line marked, the last chart dimmed", async ({ page }) => {
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await toHero(page);
  await goLive(page);
  await settled(page);
  const code = page.locator("#code");
  const original = await code.inputValue();
  const badLine = original.split("\n").findIndex((l) => l.includes('order = df["category"].tolist()')) + 1;
  await code.fill(original.replace('order = df["category"].tolist()', 'order = df["no_such_column"].tolist()'));
  await runAndWait(page, () => press(page.locator("#run")));
  await expect.soft(page.locator("#run-state")).toHaveAttribute("data-state", "error");
  await expect.soft(page.locator("#err-head")).toContainText(`KeyError: 'no_such_column' (line ${badLine} of skill.py)`);
  await expect.soft(page.locator(".hl .ln.err")).toHaveCount(1);
  await expect.soft(page.locator("#out")).toHaveClass(/stale/);
  await shot(page, w, "error");
  await finish(page, w);
});

// The worker's lock: init fails closed if it does not hold, so a live start is the first
// proof; then security.spec's own probe, run by Run, lists what user Python reaches.
test("worker lock holds and Python still starts; what the global still holds", async ({ page }) => {
  const w = await watch(page);
  const src = readFileSync(join(DEMO, "tests", "security.spec.mjs"), "utf8");
  const PAGE_CACHE = `mpl-demo-page-${manifest.build_id}`;
  const probe = src.slice(src.indexOf("const PROBE = `") + "const PROBE = `".length, src.indexOf("`;", src.indexOf("const PROBE = `")))
    .replaceAll("${manifest.pyodide}", manifest.pyodide).replaceAll("${PAGE_CACHE}", PAGE_CACHE);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  await goLive(page);
  await settled(page);
  await page.evaluate((code) => window.Playground.setText("skill", code), probe);
  await press(page.locator("#run"));
  await page.waitForFunction(() => /^(ok|error)$/.test(document.querySelector("#run-state").dataset.state), null, { timeout: LIVE_MS });
  const printed = await page.locator("#stdout").textContent();
  const all = JSON.parse(printed.trim().split("\n").pop());
  record("lock_routes", all.routes);
  record("lock_global", all.global);
  record("lock_nav", all.nav);
  const reached = Object.entries(all.routes).filter(([, v]) => !v.startsWith("blocked"));
  expect.soft(reached, "routes user Python reaches").toEqual([]);
  // Storage or other contexts still on the global (names outside the lock's list).
  const risky = all.global.filter((n) => /^(caches|Cache|CacheStorage|indexedDB|webkitIndexedDB|mozIndexedDB|IDB\w+|StorageManager|Storage\w*Bucket\w*|FileSystem\w*|webkit\w*FileSystem\w*|requestFileSystem|openDatabase\w*|cookieStore|CookieStore|BroadcastChannel|Worker|SharedWorker|Lock|LockManager|Notification|Push\w+|ServiceWorker\w*|Directory)$/.test(n))
    .concat(all.nav.filter((n) => /^(storage|storageBuckets|serviceWorker|locks|usb|hid|serial|getDirectory)$/.test(n)).map((n) => `navigator.${n}`));
  record("lock_risky_names", risky);
  // Firefox's Directory comes only from a picked or dropped folder (no constructor opens one).
  expect.soft(risky.filter((n) => n !== "Directory"), "storage/context names left").toEqual([]);
  await finish(page, w);
});

// --------------------------------------------------------------------- keyboard, motion
test("keyboard: shelves, strip, editor, Run, full size, all by keys (desktop)", async ({ page }) => {
  test.skip(isPhone(), "keyboard pass is a desktop check");
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  const steps = {};
  const tabTo = async (pred, max = 80) => {
    for (let k = 0; k < max; k++) {
      if (await page.evaluate(() => document.activeElement.id === "code")) await page.keyboard.press("Escape");
      await page.keyboard.press("Tab");
      if (await page.evaluate(pred)) return true;
    }
    return false;
  };
  steps.shelf = await tabTo(() => document.activeElement.name === "shelf");
  if (steps.shelf) {
    await page.keyboard.press("ArrowRight");
    steps.shelfArrow = await expect.poll(() => page.locator("#playground").getAttribute("data-shelf"), { timeout: 3000 }).toBe("everyday").then(() => true, () => false);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => page.locator("#playground").getAttribute("data-shelf"), { timeout: 3000 }).toBe("atlas").catch(() => {});
  }
  steps.strip = await tabTo(() => !!document.activeElement.closest("#pg-pattern"));
  if (steps.strip) {
    const before = await page.evaluate(() => window.Playground.entry().id);
    await page.keyboard.press("ArrowRight");
    steps.stripArrow = await expect.poll(() => page.evaluate(() => window.Playground.entry().id), { timeout: 3000 }).not.toBe(before).then(() => true, () => false);
  }
  // DOM (and tab) order in all three engines: tabs, Reset, Run, the code, chips, full size.
  steps.run = await tabTo(() => document.activeElement.id === "run", 20);
  if (steps.run) { await page.keyboard.press("Enter"); await live(page); await settled(page); steps.runEnter = true; }
  steps.editor = await tabTo(() => document.activeElement.id === "code", 20);
  if (steps.editor) { await page.keyboard.type("# typed by keyboard\n"); steps.typed = (await page.locator("#code").inputValue()).includes("# typed by keyboard"); }
  const full = await tabTo(() => document.activeElement.classList.contains("full-open"), 20);
  steps.fullFocus = full;
  if (full) {
    await page.keyboard.press("Enter");
    steps.fullOpen = await page.locator(".pg-full").isVisible();
    await page.keyboard.press("Escape");
    steps.fullClosedFocus = await page.evaluate(() => document.activeElement.classList.contains("full-open"));
  }
  record("keyboard", steps);
  for (const [k, v] of Object.entries(steps)) expect.soft(v, `keyboard step ${k}`).toBe(true);
  await finish(page, w);
});

test("reduced motion: no cross-fade on a redraw, no shelf glow", async ({ browser }) => {
  const ctx = await browser.newContext(ctxOpts({ reducedMotion: "reduce" }));
  const page = await ctx.newPage();
  const w = await watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground);
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  await goLive(page);
  await settled(page);
  const ghostShown = page.evaluate(() => new Promise((res) => {
    const g = document.querySelector("#out .ghost");
    if (!g) return res("no ghost element");
    const mo = new MutationObserver(() => { if (!g.hidden) { mo.disconnect(); res(true); } });
    mo.observe(g, { attributes: true });
    setTimeout(() => { mo.disconnect(); res(false); }, 8000);
  }));
  await press(page.locator("#run"));
  expect.soft(await ghostShown).toBe(false);
  await settled(page);
  await page.evaluate((id) => window.Playground.selectEntry(id), hero.id);
  await page.waitForTimeout(300);
  expect.soft(await page.locator(".shelf-opt.moved").count()).toBe(0);
  await finish(page, w);
  await ctx.close();
});
