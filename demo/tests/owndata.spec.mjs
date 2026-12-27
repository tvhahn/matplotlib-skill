// Your own data (owndata.js, move 3 of docs/specs/2026-12-21-playground-alive/plan.md), in a
// real browser with real Pyodide. Files are the repo's public datasets dropped on charts they
// were not made for, plus small hand-made ones (two columns, missing values, a wide numeric
// table, semicolons with decimal commas, quoted tab-separated, junk).
//   cd demo && DEMO_PORT=8821 npx playwright test owndata.spec.mjs   (DEMO_OUT=<build dir> for another build)
// OWNDATA_SHOTS=<dir> also writes the review screenshots (overlay, mapper, result at 1440x900
// and 390x844) there, e.g. docs/specs/2026-12-21-playground-alive/screens.
import { blogRoot } from "./blog-root.mjs";
import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = join(DEMO, "..");
const OUT = process.env.DEMO_OUT || join(DEMO, "dist");
const SHOTS = process.env.OWNDATA_SHOTS || "";
const PATH = "/matplotlib-demo/";
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
const LIVE_MS = 180000;
const manifest = JSON.parse(readFileSync(join(OUT, "matplotlib-demo", "manifest.json"), "utf8"));
mkdirSync(join(DEMO, ".cache"), { recursive: true });
const facts = {};
const record = (k, v) => { facts[k] = v; writeFileSync(join(DEMO, ".cache", "owndata-facts.json"), JSON.stringify(facts, null, 1)); };
const PLAYABLE = manifest.entries.filter((e) => e.playground !== false);

const pub = (name) => readFileSync(join(REPO, "data", "raw", "public", name), "utf8");
// Hand-made files. The semicolon one has a BOM, CRLF, decimal commas and a quoted ";".
const wide = (() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const rows = ["alpha,beta,gamma,delta,epsilon,zeta"];
  for (let i = 0; i < 120; i++) {
    const a = rnd(), d = rnd();
    rows.push([a, a * 0.8 + rnd() * 0.3, -a * 0.5 + rnd(), d, d + rnd() * 0.2, rnd()].map((v) => v.toFixed(3)).join(","));
  }
  return rows.join("\n") + "\n";
})();
const FILES = {
  "tiny.csv": "fruit,kg\napple,3\nbanana,5\ncherry,1.5\n",
  "missing.csv": "city,year,temp,rain\nOslo,2001,5.1,700\nOslo,2002,,720\nOslo,2003,5.6,NA\nRome,2001,15.2,800\nRome,2002,15.9,\nRome,2003,16.1,760\nLima,2001,19.0,10\nLima,2002,NA,12\nLima,2003,19.4,9\n,2003,7,7\n",
  "wide.csv": wide,
  "semicolon.csv": "\uFEFFregion;quarter;sales;cost\r\nNord;Q1;1234,5;800,25\r\nNord;Q2;1300,0;820,5\r\nSüd;Q1;980,75;600\r\nSüd;Q2;1010,25;640,5\r\n\"Ost; Mitte\";Q1;700,5;500\r\n\"Ost; Mitte\";Q2;760;510,75\r\n",
  "quoted.tsv": "name\tscore\tteam\n\"Smith, J\"\t81\tred\n\"O'Neil \"\"Ace\"\"\"\t77\tblue\nLee\t90\tred\nKim\t68\tblue\nNg\t85\tred\nPark\t72\tblue\n",
  // One name column and two numbers, one of them whole and all distinct (the second
  // review's file): ranked bars of visitors by city, never visitors as a category.
  "my.csv": 'city,visitors,rating\nVancouver,1200,4.5\nVictoria,800,4.1\nKelowna,450,3.9\nNanaimo,300,3.7\n"Prince <b>George</b>",220,3.2\n',
};
// The third review's edge cases. One column of whole numbers counting up (an id when a
// file has other columns; here the only data, so a histogram); a date and one value per
// week; 60 days of weather whose rain is whole millimetres (never the lines' series).
const dates = (n, step) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i * step)).toISOString().slice(0, 10));
FILES["count.csv"] = "n\n" + Array.from({ length: 24 }, (_, i) => i + 1).join("\n") + "\n";
FILES["weekly.csv"] = "date,sales\n" + dates(40, 7).map((d, i) => `${d},${100 + 3 * i + ((i * 37) % 23) - 11}`).join("\n") + "\n";
FILES["daily.csv"] = "date,temp_c,rain_mm\n" + dates(60, 1).map((d, i) => `${d},${(4 + i / 10 + ((i * 53) % 17) / 4 - 2).toFixed(1)},${(i * 29) % 7 < 3 ? 0 : (i * 31) % 13}`).join("\n") + "\n";
// The review's six-row file (ts.csv): rain in whole mm, five values in six rows.
const SIX = "date,temp_c,rain_mm\n2026-01-01,3.1,2\n2026-01-02,4.0,0\n2026-01-03,2.2,11\n2026-01-04,5.5,0\n2026-01-05,6.1,3\n2026-01-06,1.0,8\n";
for (const f of ["tips.csv", "penguins.csv", "mpg.csv", "gapminder.csv", "stocks.csv", "iowa_electricity.csv", "titanic.csv"]) FILES[f] = pub(f);
// Shapes no public table has: predictions (confusion matrix, calibration), named
// min/max/avg columns (the lollipop), long labels (kept off charts with labels along x).
for (const f of ["global_temp.csv", "fmri.csv"]) FILES[f] = pub(f);
// Dated rows, one per time: the line chart takes no series and sorts them (taxi rides come
// in no order); both land there from the Atlas.
for (const f of ["seattle_weather.csv", "taxis.csv"]) FILES[f] = pub(f);
const pre = (rel) => readFileSync(join(REPO, "data", "raw", "precomputed", rel), "utf8");
FILES["penguins_predictions.csv"] = pre("p13/penguins_predictions.csv");
FILES["breast_cancer_predictions.csv"] = pre("p13/breast_cancer_predictions.csv");
FILES["glue.csv"] = pre("p5/glue.csv");
const JUNK = Buffer.from(Array.from({ length: 3000 }, (_, i) => (i * 7919 + 13) % 256)).toString("latin1");
// 130,000 rows (1.4 MB, under the 2 MB cap): an id column of distinct strings and a number.
// Profiling once spread every distinct value into Math.max and overflowed the call stack.
const IDS = (() => {
  const rows = ["id,value"];
  for (let i = 0; i < 130000; i++) rows.push(`r${i},${(i * 37) % 1000}`);
  return rows.join("\n") + "\n";
})();
// The pure core under Node: owndata.js sets module.exports when there is no window (the
// package is an ES module, so the file runs as a script in a context of its own).
const core = () => {
  const module = { exports: {} };
  vm.runInNewContext(readFileSync(join(DEMO, "src", "js", "owndata.js"), "utf8"), { module });
  return module.exports;
};
// The visible words in <main>, counted as plates.spec counts them (its budget is 75).
const WORDS_SKIP = "textarea, .hl, .gutter, pre, select, .thumb-label, .preset, script, noscript, .visually-hidden, .proof-nums, .proof-issues";
const wordsIn = (page) => page.evaluate((SKIP) => {
  let n = 0;
  const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const el = t.parentElement;
    if (!el || el.closest(SKIP) || !el.checkVisibility({ visibilityProperty: true })) continue;
    for (const w of t.textContent.split(/\s+/)) if (/[A-Za-z]/.test(w)) n++;
  }
  return n;
}, WORDS_SKIP);

function watch(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !blogRoot(m)) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
// The page opens on an atlas plate (catalog first_entry); these tests start from the
// first pattern (P1-femto), opened from the strip (no Python).
const HERO = manifest.entries.find((e) => e.id === "P1-femto");
async function toHero(page) {
  if (manifest.entries.find((e) => e.featured)?.id === HERO.id) return;
  // The patterns are on the "everyday" shelf (atlas.js); the page opens on "atlas".
  await page.locator('.shelf input[value="everyday"]').check();
  await page.locator(`#pg-pattern [data-group="${HERO.group}"]`).click();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(HERO.id);
}
async function open(browser, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await toHero(page);
  return { ctx, page, errors };
}
const shot = async (page, name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400); // the chart's cross-fade and the matte's fade settle
  await page.screenshot({ path: join(SHOTS, `owndata-${name}.png`) });
};
// Resolves with the next skill.py result or error of the open entry (or of `id`).
const nextDraw = (page, id) => page.evaluate((id) => {
  window.__draw = new Promise((res) => {
    const offs = [];
    const done = (x) => { offs.forEach((f) => f()); res(x); };
    const mine = (r) => r.script === "skill" && r.entry === (id || window.Playground.entry().id);
    offs.push(window.Playground.on("result", (r) => { if (mine(r)) done({ ok: true, entry: r.entry, counts: r.counts }); }));
    offs.push(window.Playground.on("error", (r) => { if (mine(r)) done({ ok: false, entry: r.entry, error: r.error.message }); }));
    setTimeout(() => done({ ok: false, error: `no draw of ${id || "the open chart"} within 60 s` }), 60000);
  });
}, id || null);
const drawn = (page) => page.evaluate(() => window.__draw);
// A real drag and drop: dragenter, dragover (the overlay shows), then drop.
async function drag(page, name, text) {
  await page.evaluate(({ name, text }) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], name, { type: "text/csv" }));
    window.__dt = dt;
    document.body.dispatchEvent(new DragEvent("dragenter", { bubbles: true, dataTransfer: dt }));
    document.body.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, { name, text });
}
const release = (page) => page.evaluate(() => document.body.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: window.__dt })));
const axe = async (page) => {
  const require = createRequire(import.meta.url);
  await page.evaluate(readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const res = await page.evaluate(async () => await window.axe.run(document.querySelector("#playground"), { resultTypes: ["violations"] }));
  return res.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
};

test.describe.configure({ mode: "default" });

test("desktop: drop a CSV, mapper, re-map, honest code, dimmed strip, axe, reset", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 120000);
  const { ctx, page, errors } = await open(browser, DESKTOP);
  const hero = await page.evaluate(() => window.Playground.entry().id);
  const sample = await page.evaluate(() => document.querySelector("#code").value);

  // Static page: the only new visible word is the button's one.
  await expect(page.locator("#od-pick")).toHaveText("csv");
  await expect(page.locator("#od-pick")).toHaveAccessibleName(/^Your CSV/);
  await expect(page.locator("#od-map")).toBeHidden();

  // Dragging a file over the window shows the overlay; dropping hides it.
  await drag(page, "tips.csv", FILES["tips.csv"]);
  await expect(page.locator(".od-drop")).toBeVisible();
  await shot(page, "overlay-1440");
  await nextDraw(page);
  await release(page);
  await expect(page.locator(".od-drop")).toBeHidden();
  const r = await drawn(page);
  expect(r.ok, r.error).toBe(true);
  expect(r.counts.ERROR).toBe(0);
  expect(r.entry).toBe(hero);

  // The code shown is the code that ran: the your-data block, then the template.
  const code = await page.evaluate(() => window.Playground.text("skill"));
  expect(code).toContain("# --- your data: tips.csv, 244 rows");
  expect(code).toContain('src = pd.read_csv("data.csv")');
  expect(code).toContain('"category": src["day"]');
  expect(code).toMatch(/# Several rows per category: the mean of each/);
  expect(code).toContain('"Average Total Bill by Day"');
  expect(await page.evaluate(() => window.Playground.text("data"))).toBe(FILES["tips.csv"]);
  // plain.py and the sample presets do not apply to your data.
  await expect(page.locator("#tab-before")).toBeHidden();
  await expect(page.locator(".presets")).toBeHidden();

  // The mapper: one select per field with a choice, labelled by the field only.
  const map = page.locator("#od-map");
  await expect(map).toBeVisible();
  await expect(map.locator(".od-file")).toHaveText("tips.csv · 244 rows");
  await expect(map.locator('select[data-field="category"]')).toHaveValue("day");
  await expect(map.locator('select[data-field="value"]')).toHaveValue("total_bill");
  // .npz charts and charts the file cannot fill are dimmed. (P6, the other .npz group,
  // left the playground in the pre-publish sweep: its template clips its own legend.)
  for (const g of ["P9-pr-roc", "P3-time-series"]) {
    await expect(page.locator(`#pg-pattern [data-group="${g}"]`)).toHaveClass(/od-off/);
  }
  await expect(page.locator('#pg-pattern [data-group="P1-horizontal-bar"]')).not.toHaveClass(/od-off/);
  await shot(page, "result-1440");

  // Re-map: the script and the chart follow the select.
  await nextDraw(page);
  await map.locator('select[data-field="value"]').selectOption("tip");
  const r2 = await drawn(page);
  expect(r2.ok, r2.error).toBe(true);
  expect(r2.counts.ERROR).toBe(0);
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain('"value": src["tip"]');
  await map.locator('select[data-field="category"]').focus();
  await shot(page, "mapper-1440");
  const vs = await axe(page);
  expect(vs, vs.join("\n")).toEqual([]);

  // A dimmed chart opened anyway shows its sample and says what is missing.
  await page.locator('#pg-pattern [data-group="P3-time-series"]').click();
  await expect(map.locator(".od-msg")).toContainText("needs a date or year column");
  expect(await page.evaluate(() => window.Playground.text("skill"))).not.toContain("# --- your data");
  // A chart that can draw it gets it.
  await nextDraw(page);
  await page.locator('#pg-pattern [data-group="P4-violin-strip"]').click();
  const d = await drawn(page);
  expect(d.ok, d.error).toBe(true);
  expect(d.counts.ERROR).toBe(0);
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain("# --- your data");
  // Back on a chart already drawn for this file: its code and chart stay as they were.
  const before = await page.evaluate(() => window.Playground.text("skill"));
  await page.locator('#pg-pattern [data-group="P1-horizontal-bar"]').click();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(hero);
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain('"value": src["tip"]');
  expect(before).not.toBe(await page.evaluate(() => window.Playground.text("skill")));
  await expect(page.locator("#out")).not.toHaveClass(/od-wait/);

  // Reset: the sample data and code everywhere, the strip and the presets back.
  await nextDraw(page);
  await page.locator("#reset").click();
  const r3 = await drawn(page);
  expect(r3.ok).toBe(true);
  expect(await page.evaluate(() => document.querySelector("#code").value)).toBe(sample);
  await expect(map).toBeHidden();
  await expect(page.locator("#pg-pattern .od-off")).toHaveCount(0);
  await expect(page.locator(".presets")).toBeVisible();
  await page.locator('#pg-pattern [data-group="P4-violin-strip"]').click();
  await expect.poll(() => page.evaluate(() => window.Playground.text("skill"))).not.toContain("# --- your data");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("desktop: best fit, paste, semicolons, junk and size limits", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 120000);
  const { ctx, page, errors } = await open(browser, DESKTOP);
  // A wide all-number file cannot make ranked bars: the page moves to the heatmap.
  await nextDraw(page, "P7-penguins");
  await drag(page, "wide.csv", FILES["wide.csv"]);
  await release(page);
  const r = await drawn(page);
  expect(r.ok, r.error).toBe(true);
  expect(r.counts.ERROR).toBe(0);
  expect(await page.evaluate(() => window.Playground.entry().id)).toBe("P7-penguins");
  await expect(page.locator('#pg-pattern [data-group="P1-horizontal-bar"]')).toHaveClass(/od-off/);
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain('"How the Numbers in wide.csv Correlate"');

  // Semicolons, decimal commas, a BOM and CRLF: read as pandas will read them.
  await page.locator('#pg-pattern [data-group="P1-horizontal-bar"]').click();
  await nextDraw(page);
  await page.evaluate((t) => window.OwnData.useText(t, "semicolon.csv"), FILES["semicolon.csv"]);
  const s = await drawn(page);
  expect(s.ok, s.error).toBe(true);
  expect(s.counts.ERROR).toBe(0);
  const code = await page.evaluate(() => window.Playground.text("skill"));
  expect(code).toContain('pd.read_csv("data.csv", sep=";", decimal=",")');
  expect(await page.evaluate(() => window.Playground.text("data"))).not.toMatch(/\r|\uFEFF/);

  // Pasting a CSV with a new header into the data tab makes it the data.
  await page.locator("#tab-data").click();
  await page.locator("#code").focus();
  await page.keyboard.press("ControlOrMeta+a");
  await nextDraw(page);
  await page.evaluate((t) => {
    const ta = document.querySelector("#code");
    const dt = new DataTransfer();
    dt.setData("text/plain", t);
    ta.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }));
    document.execCommand("insertText", false, t);
  }, FILES["tiny.csv"]);
  const p = await drawn(page);
  expect(p.ok, p.error).toBe(true);
  expect(p.counts.ERROR).toBe(0);
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain('"category": src["fruit"]');
  await expect(page.locator("#od-map .od-file")).toHaveText("pasted.csv · 3 rows");

  // Junk and an oversize file are refused in a few words; the data in use stays.
  await page.evaluate((t) => window.OwnData.useText(t, "junk.csv"), JUNK);
  await expect(page.locator("#od-map .od-msg")).toHaveText("No header and rows found.");
  const big = "a,b\n" + "x,1\n".repeat(600000);
  await page.evaluate((t) => window.OwnData.useText(t, "big.csv"), big);
  await expect(page.locator("#od-map .od-msg")).toHaveText("Over 2 MB: try a smaller file.");
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain('"category": src["fruit"]');
  expect(errors).toEqual([]);
  await ctx.close();
});

test("desktop: every mapper option sticks and draws, a strip click finds the sibling, edits survive a revisit", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 300000);
  const { ctx, page, errors } = await open(browser, DESKTOP);
  await nextDraw(page);
  await drag(page, "tips.csv", FILES["tips.csv"]);
  await release(page);
  expect((await drawn(page)).ok).toBe(true);
  const map = page.locator("#od-map");

  // A strip click on a group whose first chart cannot draw the file opens the sibling
  // that can (tips has no date: the line chart gives way to the scatter), drawn once.
  await nextDraw(page, "other-penguins");
  await page.locator('#pg-pattern [data-group="other-charts"]').click();
  const s = await drawn(page);
  expect(s.ok, s.error).toBe(true);
  expect(s.entry).toBe("other-penguins");
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain("# --- your data");

  // Every option of every select, on bars, the scatter (an optional group: "none") and
  // the stacked bars (an optional value: "row count").
  const tried = [];
  for (const [g, id] of [["P1-horizontal-bar", "P1-femto"], ["other-charts", "other-penguins"], ["P11-stacked-bar", "P11-seattle-stacked"]]) {
    if (await page.evaluate(() => window.Playground.entry().id) !== id) {
      // A first visit draws; a revisit keeps its chart. Either way, wait until idle.
      await page.evaluate((id) => window.Playground.selectEntry(id), id);
      await page.waitForFunction(() => document.querySelector("#run-state").dataset.state !== "running" && !document.querySelector("#out").classList.contains("od-wait"), null, { timeout: 60000 })
        .catch(async (e) => { console.log(`not idle after opening ${id}: ${await page.evaluate(() => JSON.stringify({ entry: window.Playground.entry().id, state: document.querySelector("#run-state").dataset.state, text: document.querySelector("#run-state").textContent, out: document.querySelector("#out").className, prefs: window.OwnData.state.prefs }))}`); throw e; });
      await page.waitForTimeout(300);
    }
    for (const field of await map.locator("select").evaluateAll((els) => els.map((e) => e.dataset.field))) {
      const values = await map.locator(`select[data-field="${field}"] option`).evaluateAll((os) => os.map((o) => o.value));
      for (const v of values) {
        const sel = map.locator(`select[data-field="${field}"]`);
        if ((await sel.inputValue()) === v) continue;
        await nextDraw(page, id);
        await sel.selectOption(v);
        const d = await drawn(page);
        if (!d.ok) console.log(`no draw after ${id} ${field}=${v}: ${await page.evaluate(() => JSON.stringify({ entry: window.Playground.entry().id, state: document.querySelector("#run-state").dataset.state, prefs: window.OwnData.state.prefs }))}`);
        tried.push(`${id} ${field}=${v || "none"}`);
        expect(d.ok, `${id} ${field}=${v}: ${d.error}`).toBe(true);
        expect(d.counts.ERROR, `${id} ${field}=${v}`).toBe(0);
        await expect(map.locator(`select[data-field="${field}"]`)).toHaveValue(v); // it sticks
        const code = await page.evaluate(() => window.Playground.text("skill"));
        if (v && v !== "count") expect(code).toContain(`"${field}": src["${v}"]`);
        else expect(code).toContain(`df["${field}"] = `);
      }
    }
  }
  console.log(`mapper options drawn: ${tried.length}`);
  expect(tried.length).toBeGreaterThan(8);

  // An edit to your-data code survives leaving the chart and coming back.
  await page.locator('#pg-pattern [data-group="P1-horizontal-bar"]').click();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe("P1-femto");
  await page.evaluate(() => { const t = window.Playground.text("skill"); window.Playground.setText("skill", t + "\n# kept\n", { source: "edit" }); });
  await page.locator('#pg-pattern [data-group="P4-violin-strip"]').click();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe("P4-penguins");
  await page.locator('#pg-pattern [data-group="P1-horizontal-bar"]').click();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe("P1-femto");
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain("# kept");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("desktop: a reload brings your file back with its chart state (share.js keeps the texts)", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 120000);
  const { ctx, page, errors } = await open(browser, DESKTOP);
  await nextDraw(page);
  await drag(page, "tips.csv", FILES["tips.csv"]);
  await release(page);
  expect((await drawn(page)).ok).toBe(true);
  await page.waitForTimeout(800); // share.js writes its session copy after a pause
  await page.reload();
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await expect(page.locator("#od-map .od-file")).toHaveText("your file · 244 rows");
  await expect(page.locator('#pg-pattern [data-group="P9-pr-roc"]')).toHaveClass(/od-off/);
  await expect(page.locator("#tab-before")).toBeHidden();
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain('"category": src["day"]');
  // Run draws the kept code on the kept file; Reset returns the sample.
  await nextDraw(page);
  await page.locator("#run").click();
  const r = await drawn(page);
  expect(r.ok, r.error).toBe(true);
  expect(r.counts.ERROR).toBe(0);
  await page.locator("#reset").click();
  await expect(page.locator("#od-map")).toBeHidden();
  await expect(page.locator("#pg-pattern .od-off")).toHaveCount(0);
  expect(errors).toEqual([]);
  await ctx.close();
});

// Every file on every chart that says it can draw it: zero checker ERRORs in Pyodide.
for (const [name, text] of Object.entries(FILES)) {
  test(`matrix: ${name} on every chart that takes it`, async ({ browser }) => {
    test.setTimeout(LIVE_MS + 240000);
    const { ctx, page, errors } = await open(browser, DESKTOP);
    await page.evaluate(() => window.Playground.ensureLive("test"));
    await page.waitForFunction(() => document.documentElement.dataset.live === "1", null, { timeout: LIVE_MS });
    // The file draws on the open chart, or on the best fit the page moves to.
    await page.evaluate(() => {
      window.__first = new Promise((res) => {
        const offs = [];
        const done = (x) => { offs.forEach((f) => f()); res(x); };
        offs.push(window.Playground.on("result", (r) => { if (r.script === "skill") done({ ok: true, entry: r.entry, counts: r.counts }); }));
        offs.push(window.Playground.on("error", (r) => { if (r.script === "skill") done({ ok: false, entry: r.entry, error: r.error.message }); }));
      });
    });
    await page.evaluate(({ t, n }) => window.OwnData.useText(t, n), { t: text, n: name });
    const first = await page.evaluate(() => window.__first);
    const ids = await page.evaluate(() => [...window.OwnData.fits()].filter(([, p]) => p.ok).map(([id]) => id));
    const seen = new Set();
    const out = [];
    const firstRec = PLAYABLE.find((e) => e.id === first.entry);
    if (firstRec && firstRec.roles) {
      seen.add(firstRec.roles.script);
      out.push({ id: first.entry, ...first, own: (await page.evaluate(() => window.Playground.text("skill"))).includes("# --- your data") });
    }
    for (const id of ids) {
      const rec = PLAYABLE.find((e) => e.id === id);
      if (seen.has(rec.roles.script)) continue; // entries of one template draw the same script
      seen.add(rec.roles.script);
      await nextDraw(page, id);
      await page.evaluate((id) => window.Playground.selectEntry(id), id);
      const d = await drawn(page);
      const code = await page.evaluate(() => window.Playground.text("skill"));
      out.push({ id, ...d, own: code.includes("# --- your data") });
    }
    console.log(`${name}: ${out.map((o) => `${o.id} ${o.ok ? `E${o.counts.ERROR}` : `FAIL ${o.error}`}`).join(", ")}`);
    expect(out.length).toBeGreaterThan(0);
    const must = { "penguins_predictions.csv": "P13-penguins", "breast_cancer_predictions.csv": "P13-cancer", "glue.csv": "P5-classifiers", "global_temp.csv": "P3-temp", "fmri.csv": "P12-fmri", "count.csv": "other-diamonds", "weekly.csv": "other-stocks", "daily.csv": "other-stocks" }[name];
    if (must) expect(out.map((o) => o.id)).toContain(must);
    for (const o of out) {
      expect(o.ok, `${name} on ${o.id}: ${o.error}`).toBe(true);
      expect(o.own, `${name} on ${o.id}`).toBe(true);
      expect(o.counts.ERROR, `${name} on ${o.id}`).toBe(0);
    }
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

test("phone at 390: the picker, the overlay, the mapper, no sideways scroll", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 60000);
  const { ctx, page, errors } = await open(browser, PHONE);
  await expect(page.locator("#od-pick")).toBeVisible();
  await drag(page, "penguins.csv", FILES["penguins.csv"]);
  await expect(page.locator(".od-drop")).toBeVisible();
  await shot(page, "overlay-390");
  await page.evaluate(() => document.body.dispatchEvent(new DragEvent("dragleave", { bubbles: true, dataTransfer: window.__dt })));
  await expect(page.locator(".od-drop")).toBeHidden();
  // The button opens a file picker.
  await nextDraw(page);
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#od-pick").click();
  await (await chooser).setFiles({ name: "penguins.csv", mimeType: "text/csv", buffer: Buffer.from(FILES["penguins.csv"]) });
  const r = await drawn(page);
  expect(r.ok, r.error).toBe(true);
  expect(r.counts.ERROR).toBe(0);
  await page.locator("#od-map").scrollIntoViewIfNeeded();
  await shot(page, "mapper-390");
  await page.locator("#out").scrollIntoViewIfNeeded();
  await shot(page, "result-390");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const vs = await axe(page);
  expect(vs, vs.join("\n")).toEqual([]);
  expect(errors).toEqual([]);
  await ctx.close();
});

// ------------------------------------------------------------------ together
// Your data with the other moves: scrubbing and live typing, share links, session keep,
// Reset, the service worker (share.spec), phones, and the big-file editor.
const STALL = async (browser, opts) => {
  const ctx = await browser.newContext(opts);
  await ctx.route(/cdn\.jsdelivr\.net/, () => {});
  return ctx;
};
// The centre of the first number handle on the first editor line containing `lineText`.
async function numberAt(page, lineText) {
  await page.evaluate((lineText) => {
    const ta = document.querySelector("#code");
    const k = [...document.querySelectorAll("#hl .ln")].findIndex((l) => l.textContent.includes(lineText));
    ta.scrollTop = Math.max(0, k * parseFloat(getComputedStyle(ta).lineHeight) - ta.clientHeight / 3);
    ta.scrollLeft = 0;
  }, lineText);
  await page.waitForTimeout(80);
  return page.evaluate((lineText) => {
    const ln = [...document.querySelectorAll("#hl .ln")].find((l) => l.textContent.includes(lineText));
    const sp = ln && ln.querySelector(".sc-num");
    if (!sp) return null;
    const r = sp.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: sp.textContent };
  }, lineText);
}
async function scrub(page, at, dx) {
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(at.x + (dx * k) / 8, at.y);
  await page.mouse.up();
}
// plain.py runs (results and errors) seen by the page.
const watchBefore = (page) => page.evaluate(() => {
  window.__before = [];
  window.Playground.on("result", (r) => { if (r.script === "before") window.__before.push("ok"); });
  window.Playground.on("error", (r) => { if (r.script === "before") window.__before.push(r.error.message); });
});

test("together: scrub and type on your data, link it with the data, open it whole, reload, drop again, Reset", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 240000);
  const { ctx, page, errors } = await open(browser, DESKTOP);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const sample = await page.inputValue("#code");
  await page.locator("#run").click();
  await expect(page.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_MS });
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ready");
  await watchBefore(page);

  // Your file, re-mapped: value = rain.
  await nextDraw(page);
  await drag(page, "missing.csv", FILES["missing.csv"]);
  await release(page);
  expect((await drawn(page)).ok).toBe(true);
  await nextDraw(page);
  await page.locator('#od-map select[data-field="value"]').selectOption("rain");
  expect((await drawn(page)).ok).toBe(true);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", /^(ok|ready)$/);

  // Scrub figsize 7 -> wider: frames draw, the release checks once; the state settles.
  const h = await numberAt(page, "figsize=(");
  expect(h && h.text).toBe("7");
  const wide = page.evaluate(() => new Promise((res) => {
    const off = window.Playground.on("result", (r) => { if (r.script === "skill" && r.checked && r.reason === "scrub") { off(); res(r.size_px); } });
  }));
  await scrub(page, h, 20);
  expect((await wide)[0]).toBeGreaterThan(1150);
  expect(await page.inputValue("#code")).toContain("figsize=(11, ");
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok", { timeout: 30000 });

  // Live typing: a new title reaches the chart with no Run.
  const typed = (await page.inputValue("#code")).replace(/(ax\.set_title\(")[^"]*/, "$1Typed on your data");
  await page.locator("#code").fill(typed);
  await expect(page.locator("#out-img")).toHaveAttribute("alt", /Typed on your data/, { timeout: 30000 });
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", "ok");

  // Another chart that fits: opened without a plain.py run (it cannot read your file).
  await nextDraw(page);
  await page.locator('#pg-pattern [data-group="P2-vertical-bar"]').click();
  expect((await drawn(page)).ok).toBe(true);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__before)).toEqual([]);
  await expect(page.locator("#run-state")).toHaveAttribute("data-state", /^(ok|ready)$/);
  await page.locator('#pg-pattern [data-group="P1-horizontal-bar"]').click();
  await expect.poll(() => page.inputValue("#code")).toBe(typed);

  // The link carries your data and says so, by name and on the button.
  await expect(page.locator(".share-link")).toHaveAccessibleName(/your data/);
  await page.locator(".share-link").click();
  await expect(page.locator(".share-link")).toHaveText("copied, with your data");
  await expect(page.locator(".share-link")).toHaveAttribute("data-carries", "data");
  const url = await page.evaluate(() => navigator.clipboard.readText());
  record("link_length_own_data", url.length);

  // Opened elsewhere (no Python): the chart, your code and file, the mapper as mapped,
  // the dimmed strip, no plain.py tab.
  const ctx2 = await STALL(browser, DESKTOP);
  const p2 = await ctx2.newPage();
  const errors2 = watch(p2);
  await p2.goto(url);
  await expect(p2.locator("html")).toHaveAttribute("data-link", "edited");
  await expect(p2.locator("html")).toHaveAttribute("data-owndata", "1");
  expect(await p2.inputValue("#code")).toBe(typed);
  expect(await p2.evaluate(() => window.Playground.text("data"))).toBe(FILES["missing.csv"]);
  await expect(p2.locator("#od-map .od-file")).toHaveText("your file · 10 rows");
  await expect(p2.locator('#od-map select[data-field="value"]')).toHaveValue("rain");
  await expect(p2.locator('#pg-pattern [data-group="P9-pr-roc"]')).toHaveClass(/od-off/);
  await expect(p2.locator("#tab-before")).toBeHidden();
  await expect(p2.locator(".presets")).toBeHidden();
  await expect(p2.locator(".share-link")).toHaveAccessibleName(/your data/);
  // Marked as a drop marks: the your-data block, the lines it filled, the typed title;
  // the sample's pre-render is dimmed until your code runs.
  await expect.poll(() => p2.locator(".hl .ln.changed").count()).toBeLessThan(20);
  expect(await p2.locator(".hl .ln.changed").count()).toBeGreaterThan(4);
  await expect(p2.locator("#out")).toHaveClass(/od-wait/);
  // The dim follows the open chart: a chart that cannot draw the file shows its sample
  // with its sample code, undimmed; back on yours, dimmed again until Run.
  await p2.locator('#pg-pattern [data-group="P9-pr-roc"]').click();
  await expect.poll(() => p2.evaluate(() => window.Playground.entry().id)).toMatch(/^P9-/);
  await expect(p2.locator("#out")).not.toHaveClass(/od-wait/);
  await p2.locator('#pg-pattern [data-group="P1-horizontal-bar"]').click();
  await expect.poll(() => p2.inputValue("#code")).toBe(typed);
  await expect(p2.locator("#out")).toHaveClass(/od-wait/);
  const vs = await axe(p2);
  expect(vs, vs.join("\n")).toEqual([]);
  if (SHOTS) await p2.screenshot({ path: join(SHOTS, "owndata-opened-link-1440.png") });

  // A reload keeps it (session keep and owndata agree), mapping included.
  await p2.waitForTimeout(800);
  await p2.reload();
  await expect(p2.locator("#od-map .od-file")).toHaveText("your file · 10 rows");
  await expect(p2.locator('#od-map select[data-field="value"]')).toHaveValue("rain");
  expect(await p2.inputValue("#code")).toBe(typed);

  // Dropping another file on the opened link: it becomes your data.
  await drag(p2, "tips.csv", FILES["tips.csv"]);
  await release(p2);
  await expect(p2.locator("#od-map .od-file")).toHaveText("tips.csv · 244 rows");
  expect(await p2.inputValue("#code")).toContain("# --- your data: tips.csv, 244 rows");

  // Reset: the sample everywhere, the link state gone.
  await p2.locator("#reset").click();
  await expect(p2.locator("html")).not.toHaveAttribute("data-owndata", /.*/);
  await expect(p2.locator("#od-map")).toBeHidden();
  await expect(p2.locator("#pg-pattern .od-off")).toHaveCount(0);
  expect(await p2.inputValue("#code")).toBe(sample);
  await expect(p2.locator("#dirty")).toBeHidden();
  await expect(p2.locator("#run")).not.toHaveClass(/nudge/);
  await expect(p2.locator(".share-link")).toHaveAccessibleName(/^Link: copies a link to this chart and your code$/);
  expect(errors2).toEqual([]);
  await ctx2.close();

  // Reset on the first page (your data, scrubbed and typed): the sample, drawn.
  await nextDraw(page);
  await page.locator("#reset").click();
  expect((await drawn(page)).ok).toBe(true);
  expect(await page.inputValue("#code")).toBe(sample);
  await expect(page.locator("#od-map")).toBeHidden();
  expect(errors).toEqual([]);
  await ctx.close();
});

test("together: a file too big for a link: the link holds the code only and says so", async ({ browser }) => {
  const ctx = await STALL(browser, DESKTOP);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await page.evaluate((t) => window.OwnData.useText(t, "gapminder.csv"), FILES["gapminder.csv"]);
  await expect(page.locator("html")).toHaveAttribute("data-owndata", "1");
  await page.locator(".share-link").click();
  await expect(page.locator(".share-link")).toHaveText("copied, code only");
  await expect(page.locator(".share-link")).toHaveAttribute("data-carries", "code");
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url.length).toBeLessThanOrEqual(8000);
  // Opened in a tab with another file in use: the link's chart runs on the sample, so
  // that file is no longer in use (no mapper over sample data).
  const p3 = await ctx.newPage();
  const errors3 = watch(p3);
  await p3.goto(PATH);
  await p3.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await p3.evaluate((t) => window.OwnData.useText(t, "tips.csv"), FILES["tips.csv"]);
  await expect(p3.locator("#od-map .od-file")).toHaveText("tips.csv · 244 rows");
  await p3.evaluate((u) => { location.hash = new URL(u).hash; }, url);
  await expect(p3.locator("html")).toHaveAttribute("data-link", "edited");
  await expect(p3.locator("html")).not.toHaveAttribute("data-owndata", /.*/);
  await expect(p3.locator("#od-map")).toBeHidden();
  expect(await p3.inputValue("#code")).toContain("# --- your data: gapminder.csv");
  expect(errors3).toEqual([]);
  await p3.close();
  // On a chart that cannot draw the file (its sample shown), the link claims no data.
  await page.locator('#pg-pattern [data-group="P9-pr-roc"]').click();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toMatch(/^P9-/);
  await page.waitForTimeout(2400); // the last confirmation clears
  await page.locator(".share-link").click();
  await expect(page.locator(".share-link")).toHaveText("copied");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("together: phones: no intent preload (portrait or landscape); a dropped file starts Python", async ({ browser }) => {
  for (const vp of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    const ctx = await STALL(browser, { ...PHONE, viewport: vp });
    const page = await ctx.newPage();
    const cdn = [];
    page.on("request", (r) => { if (/cdn\.jsdelivr\.net/.test(r.url())) cdn.push(r.url()); });
    await page.goto(PATH);
    await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
    expect(await page.evaluate(() => window.Playground.eager())).toBe(false);
    await page.locator("#code").tap();
    await page.keyboard.type("# a note\n");
    await page.waitForTimeout(1200);
    expect(cdn).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.dataset.pyStart)).toBeUndefined();
    await drag(page, "tiny.csv", FILES["tiny.csv"]);
    await release(page);
    await expect(page.locator("html")).toHaveAttribute("data-py-start", "owndata");
    await expect.poll(() => cdn.length).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await ctx.close();
  }
});

test("together: a big file in the data tab is plain text in the textarea, and typing stays quick", async ({ browser }) => {
  const ctx = await STALL(browser, DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  const rows = ["id,cut,carat,price"];
  for (let i = 0, n = 0; n < 1.9e6; i += 1) {
    const r = `${i},${["Ideal", "Good", "Fair"][i % 3]},${(i % 300) / 100},${300 + (i % 9000)}`;
    rows.push(r);
    n += r.length + 1;
  }
  const big = rows.join("\n") + "\n";
  await page.evaluate(async (t) => { await window.OwnData.useText(t, "big.csv"); await window.Playground.showFile("data"); }, big);
  await expect(page.locator("#code")).toHaveClass(/\braw\b/);
  expect(await page.$eval("#hl", (h) => h.childNodes.length)).toBe(0);
  const ms = await page.evaluate(async () => {
    const ta = document.getElementById("code");
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    const out = [];
    for (let k = 0; k < 5; k++) {
      const t0 = performance.now();
      document.execCommand("insertText", false, "7");
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      out.push(Math.round(performance.now() - t0));
    }
    return out;
  });
  record("big_csv_keystroke_ms", ms);
  expect(await page.evaluate(() => window.Playground.text("data").endsWith("77777"))).toBe(true);
  expect(Math.min(...ms)).toBeLessThan(400);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "owndata-big-raw-1440.png") });
  // Back on skill.py: highlighted again.
  await page.locator("#tab-skill").click();
  await expect(page.locator("#code")).not.toHaveClass(/\braw\b/);
  expect(await page.$eval("#hl", (h) => h.querySelectorAll(".ln").length)).toBeGreaterThan(10);
  // A reload keeps a file this big (over a link's 400,000 characters): code and data
  // come back together, and so does its state.
  const code = await page.inputValue("#code");
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await expect(page.locator("#od-map .od-file")).toHaveText(/^your file · [\d,]{6,} rows$/);
  expect(await page.inputValue("#code")).toBe(code);
  expect(await page.evaluate(() => window.Playground.text("data").endsWith("77777\n") || window.Playground.text("data").endsWith("77777"))).toBe(true);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("together: your file on two charts, both edited, a reload: each keeps its edits, one file", async ({ browser }) => {
  const ctx = await STALL(browser, DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await toHero(page);
  await page.evaluate((t) => window.OwnData.useText(t, "missing.csv"), FILES["missing.csv"]);
  const edit = (tag) => page.evaluate((tag) => {
    const t = window.Playground.text("skill") + `# ${tag}\n`;
    window.Playground.setText("skill", t, { source: "edit" });
    return { id: window.Playground.entry().id, code: t };
  }, tag);
  const a = await edit("edited on the first chart");
  const opened = page.evaluate(() => new Promise((res) => { const off = window.Playground.on("entry", (e) => { off(); res(e.id); }); }));
  await page.locator('#pg-pattern [data-group="P2-vertical-bar"]').click();
  expect(await opened).toMatch(/^P2-/);
  expect(await page.evaluate(() => window.Playground.text("skill"))).toContain("# --- your data: missing.csv");
  const b = await edit("edited on the second chart");
  expect(b.id).not.toBe(a.id);
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(b.id);
  await expect.poll(() => page.inputValue("#code")).toBe(b.code);
  await expect(page.locator("#od-map .od-file")).toHaveText("your file · 10 rows");
  const version = await page.evaluate(() => window.OwnData.state.version);
  await page.locator('#pg-pattern [data-group="P1-horizontal-bar"]').click();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(a.id);
  await expect.poll(() => page.inputValue("#code")).toBe(a.code);
  await page.waitForTimeout(500);
  expect(await page.inputValue("#code")).toBe(a.code); // not rebuilt over the kept edit
  expect(await page.evaluate(() => window.OwnData.state.version)).toBe(version);
  await expect(page.locator("#od-map .od-file")).toHaveText("your file · 10 rows");
  await expect(page.locator("#tab-before")).toBeHidden();
  expect(errors).toEqual([]);
  await ctx.close();
});

test("together: a code-only link of your data, run elsewhere: the error is named, not 'ready'", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 60000);
  const ctx = await STALL(browser, DESKTOP);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await page.evaluate((t) => window.OwnData.useText(t, "gapminder.csv"), FILES["gapminder.csv"]);
  await page.locator(".share-link").click();
  await expect(page.locator(".share-link")).toHaveText("copied, code only");
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await ctx.close();
  // The known rough edge: code for your columns over the sample data fails on Run. The
  // live start's failed first draw keeps #run-state at "error" with its message.
  const ctx2 = await browser.newContext(DESKTOP);
  const p2 = await ctx2.newPage();
  await p2.goto(url);
  await expect(p2.locator("html")).toHaveAttribute("data-link", "edited");
  await p2.locator("#run").click();
  await expect(p2.locator("html")).toHaveAttribute("data-live", "1", { timeout: LIVE_MS });
  await expect(p2.locator("#run-state")).toHaveAttribute("data-state", "error", { timeout: 30000 });
  await p2.waitForTimeout(1500);
  await expect(p2.locator("#run-state")).toHaveAttribute("data-state", "error");
  await expect(p2.locator("#err-head")).toContainText("KeyError");
  await ctx2.close();
});

test("together: typing while a newly opened chart loads is not kept under that chart", async ({ browser }) => {
  const ctx = await STALL(browser, DESKTOP);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
  await page.evaluate(() => window.Playground.ready());
  await toHero(page); // the patterns' shelf, from the chart open there
  const sample = await page.inputValue("#code");
  await ctx.route(/\/py\/charts\/P2-/, async (r) => { await new Promise((res) => setTimeout(res, 1500)); await r.continue(); });
  await page.locator('#pg-pattern [data-group="P2-vertical-bar"]').click();
  await page.locator("#code").focus();
  await page.keyboard.type("# typed while loading\n");
  await expect.poll(() => page.evaluate(() => window.Playground.text("skill"))).toContain("P2");
  await page.waitForTimeout(800);
  const kept = await page.evaluate(() => Object.fromEntries(Object.keys(sessionStorage).filter((k) => k.startsWith("mpl-demo:edits:")).map((k) => [k, sessionStorage.getItem(k)])));
  for (const v of Object.values(kept)) expect(v).not.toContain(sample.split("\n")[1]);
  expect(await page.evaluate(() => window.Playground.text("skill"))).not.toContain("typed while loading");
  expect(errors).toEqual([]);
  await ctx.close();
});

// ------------------------------------------------------------------ the Atlas, and stopping
// Plates take no file: a file dropped on the Atlas opens the pattern that draws it, the
// plates stay bright, and a plate opened meanwhile draws its own data and says so ("sample
// data" after its name, only while a file is in use). The "×" beside the file's name in
// the mapper row ends the file's use.
const PHONE2 = { ...PHONE, deviceScaleFactor: 2 };
for (const [w, opts] of [["1440", DESKTOP], ["390", PHONE2]]) {
  test(`atlas at ${w}: a file dropped on a plate opens a pattern; plates stay bright, open on their sample data and say so; × stops`, async ({ browser }) => {
    const ctx = await STALL(browser, opts);
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.goto(PATH);
    await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
    await page.evaluate(() => window.Playground.ready());
    await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "atlas");
    const plateId = await page.evaluate(() => window.Playground.entry().id);
    const rec = PLAYABLE.find((e) => e.id === plateId);
    expect(rec.kind).toBe("plate");
    const sampleCode = await page.inputValue("#code");
    // At rest no new words: the tag and the stop button are hidden.
    await expect(page.locator(".od-sample")).toBeHidden();
    await expect(page.locator(".od-stop")).toBeHidden();

    // Dropped on the plate: the page opens the pattern that draws the file, on Everyday.
    await drag(page, "tiny.csv", FILES["tiny.csv"]);
    await release(page);
    await expect(page.locator("html")).toHaveAttribute("data-owndata", "1");
    await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "everyday");
    await expect.poll(() => page.evaluate(() => window.Playground.text("skill"))).toContain("# --- your data: tiny.csv, 3 rows");
    const moved = await page.evaluate(() => window.Playground.entry().id);
    expect(PLAYABLE.find((e) => e.id === moved).kind).toBeUndefined();
    // The plates stay bright; the patterns that cannot draw the file still dim.
    const plates = page.locator('#pg-pattern .thumb[data-shelf="atlas"]');
    expect(await plates.count()).toBe(PLAYABLE.filter((e) => e.kind === "plate").length);
    await expect(page.locator('#pg-pattern .thumb[data-shelf="atlas"].od-off')).toHaveCount(0);
    expect(await plates.evaluateAll((ts) => ts.filter((t) => t.hasAttribute("title") && /Your file/.test(t.title)).length)).toBe(0);
    await expect(page.locator('#pg-pattern [data-group="P9-pr-roc"]')).toHaveClass(/od-off/);

    // Back on the Atlas: the plate as it was, on its own data, its picture, and the tag.
    await page.locator('.shelf input[value="atlas"]').check({ force: true });
    await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(plateId);
    await expect.poll(() => page.inputValue("#code")).toBe(sampleCode);
    await expect(page.locator("#out-img")).toHaveAttribute("src", new RegExp(`${rec.variants.skill.prerender.replace(/\./g, "\\.")}$`));
    await expect(page.locator(".pg-form + .od-sample")).toBeVisible();
    await expect(page.locator(".od-sample")).toHaveText("sample data");
    await expect(page.locator(".presets")).toBeVisible(); // a plate's chips work on its data
    const map = page.locator("#od-map");
    await expect(map).toBeVisible();
    await expect(map.locator(".od-file")).toHaveText("tiny.csv · 3 rows");
    await expect(map.locator(".od-msg")).toBeHidden(); // no "cannot draw" sentence on a plate
    const stop = map.locator(".od-stop");
    await expect(stop).toBeVisible();
    await expect(stop).toHaveText("×");
    await expect(stop).toHaveAccessibleName("Stop using tiny.csv");
    // Another plate from the strip: opened on its sample, no dim, no dead end.
    const otherId = await page.locator('#pg-pattern .thumb[data-shelf="atlas"]:not([aria-pressed="true"])').first().getAttribute("data-group");
    await page.locator(`#pg-pattern [data-group="${otherId}"]`).click();
    await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(otherId);
    await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "atlas");
    await expect.poll(async () => page.evaluate(async (id) => window.Playground.text("skill") === (await window.Playground.originals(id)).skill, otherId)).toBe(true);
    await expect(page.locator(".od-sample")).toBeVisible();
    await expect(map.locator(".od-msg")).toBeHidden();
    await expect(page.locator('#pg-pattern .thumb[data-shelf="atlas"].od-off')).toHaveCount(0);
    const vs = await axe(page);
    expect(vs, vs.join("\n")).toEqual([]);
    const words = await wordsIn(page);
    record(`atlas_own_data_words_${w}`, words);
    expect(words).toBeLessThan(100); // the use_when caption: see plates.spec WORD_LIMIT
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await page.locator(".od-sample").scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(SHOTS, `owndata-atlas-${w}.png`) });
      await map.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await page.screenshot({ path: join(SHOTS, `owndata-atlas-map-${w}.png`) });
    }

    // ×: the file's use ends; the strip, the mapper and the plate return to normal.
    await stop.click();
    await expect(page.locator("html")).not.toHaveAttribute("data-owndata", /.*/);
    await expect(map).toBeHidden();
    await expect(page.locator(".od-sample")).toBeHidden();
    await expect(page.locator("#pg-pattern .od-off")).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement.matches('#pg-pattern .thumb[aria-pressed="true"]'))).toBe(true);
    // The pattern the file was drawn on has its sample texts again when opened.
    await page.locator('.shelf input[value="everyday"]').check({ force: true });
    await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(moved);
    await expect.poll(async () => page.evaluate(async (id) => {
      const o = await window.Playground.originals(id);
      return window.Playground.text("skill") === o.skill && window.Playground.text("data") === o.data;
    }, moved)).toBe(true);
    await expect(page.locator("#od-pick")).toBeVisible();
    await expect(map).toBeHidden();
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

test("desktop: × beside the file's name ends its use: the open chart draws its sample, another gets its own back when opened", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 120000);
  const { ctx, page, errors } = await open(browser, DESKTOP);
  const hero = await page.evaluate(() => window.Playground.entry().id);
  const sample = await page.inputValue("#code");
  await nextDraw(page);
  await drag(page, "tips.csv", FILES["tips.csv"]);
  await release(page);
  expect((await drawn(page)).ok).toBe(true);
  // A second chart drawn for the file, then back on the first.
  await nextDraw(page);
  await page.locator('#pg-pattern [data-group="P4-violin-strip"]').click();
  expect((await drawn(page)).ok).toBe(true);
  const violin = await page.evaluate(() => window.Playground.entry().id);
  // A plate opened live under the file: drawn on its own data, tagged, not dimmed.
  await nextDraw(page, "bump");
  await page.evaluate(() => window.Playground.selectEntry("bump"));
  const b = await drawn(page);
  expect(b.ok, b.error).toBe(true);
  expect(b.counts.ERROR).toBe(0);
  await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "atlas");
  expect(await page.evaluate(() => window.Playground.text("skill"))).not.toContain("# --- your data");
  await expect(page.locator(".od-sample")).toBeVisible();
  await expect(page.locator("#out")).not.toHaveClass(/od-wait/);
  await expect(page.locator('#pg-pattern .thumb[data-shelf="atlas"].od-off')).toHaveCount(0);
  await page.locator('.shelf input[value="everyday"]').check({ force: true });
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(violin);
  await page.locator('#pg-pattern [data-group="P1-horizontal-bar"]').click();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(hero);
  await expect(page.locator(".od-sample")).toBeHidden(); // patterns take the file: no tag
  const stop = page.locator("#od-map .od-stop");
  await expect(stop).toHaveAccessibleName("Stop using tips.csv");
  await nextDraw(page);
  await stop.click();
  const r = await drawn(page);
  expect(r.ok, r.error).toBe(true);
  expect(r.counts.ERROR).toBe(0);
  expect(await page.inputValue("#code")).toBe(sample);
  expect(await page.evaluate(async (id) => window.Playground.text("data") === (await window.Playground.originals(id)).data, hero)).toBe(true);
  await expect(page.locator("html")).not.toHaveAttribute("data-owndata", /.*/);
  await expect(page.locator("#od-map")).toBeHidden();
  await expect(page.locator("#pg-pattern .od-off")).toHaveCount(0);
  await expect(page.locator(".presets")).toBeVisible();
  await expect(page.locator("#tab-before")).toBeVisible();
  expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe("od-pick");
  await page.locator('#pg-pattern [data-group="P4-violin-strip"]').click();
  await expect.poll(() => page.evaluate(() => window.Playground.entry().id)).toBe(violin);
  await expect.poll(async () => page.evaluate(async (id) => window.Playground.text("skill") === (await window.Playground.originals(id)).skill, violin)).toBe(true);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("core: a column of 130,000 distinct values is profiled (no call-stack overflow)", () => {
  const t = core().parse(IDS);
  expect(t.error).toBeUndefined();
  expect(t.rows).toBe(130000);
  expect(t.profile[0]).toMatchObject({ name: "id", type: "text", levels: 130000, chars: 7 });
  expect(t.profile[1]).toMatchObject({ name: "value", type: "number", levels: 1000, min: 0, max: 999 });
});

// A whole-number column with one row per value is a measure, not a category: my.csv
// (city, visitors, rating) makes ranked bars of visitors by city from any start, the
// Atlas included (it once landed on stacked bars with visitors along x).
test("core: a name column and numbers land on ranked bars; an all-distinct whole number is never a category", () => {
  const C = core();
  const t = C.parse(FILES["my.csv"]);
  expect(t.error).toBeUndefined();
  const fits = new Map(PLAYABLE.map((e) => [e.id, C.plan(e, t, {})]));
  for (const [id, pl] of fits) {
    if (!pl.fields) continue;
    for (const [f, x] of Object.entries(pl.fields)) {
      if (String(x.spec.type).split("|").includes("label")) expect(x.col, `${id} ${f}`).not.toBe("visitors");
    }
  }
  const plate = PLAYABLE.find((e) => e.kind === "plate");
  for (const from of [plate, HERO]) {
    const to = C.land(PLAYABLE, fits, t, from);
    expect(to && to.id, `from ${from.id}`).toBe("P1-femto");
    expect(fits.get(to.id).pick).toEqual({ category: "city", value: "visitors" });
  }
  // The scatter colours each city by itself: that grouping does not outweigh ranked bars.
  expect(fits.get("other-penguins").ok).toBe(true);
  expect(C.best(PLAYABLE, fits, t).id).toBe("P1-femto");
  // Visitors in the years' range (spread wide: not years), and a third number (the
  // heatmap would drop the names): still ranked bars of visitors by city, from anywhere.
  for (const text of [
    "city,visitors,rating\nVancouver,1200,4.5\nVictoria,1800,4.1\nKelowna,1450,3.9\nNanaimo,1300,3.7\nPG,2000,3.2\n",
    "city,visitors,rating,area\nVancouver,1200,4.5,115\nVictoria,800,4.1,19.5\nKelowna,450,3.9,211\nNanaimo,300,3.7,91\nPrince George,220,3.2,318\n",
  ]) {
    const t2 = C.parse(text);
    expect(t2.profile[1].year).toBe(false);
    const f2 = new Map(PLAYABLE.map((e) => [e.id, C.plan(e, t2, {})]));
    for (const from of [plate, HERO]) {
      const to = C.land(PLAYABLE, f2, t2, from);
      expect(to && to.id, `${text.split("\n")[0]} from ${from.id}`).toBe("P1-femto");
      expect(f2.get(to.id).pick).toEqual({ category: "city", value: "visitors" });
    }
  }
});

// The third review's edge cases. One column of numbers is a histogram (1..n too: a count
// is an id only beside other columns). One column of text has a header and rows: refused
// as "no chart", not as junk. A file with dates lands on the line chart from anywhere, and
// a whole-number measure (rain_mm, mostly distinct or named with a unit) is never its
// series, nor any chart's category; with one row per date there is no series at all.
test("core: one number column is a histogram, one text column no chart; dates land on lines, no number as the series", () => {
  const C = core();
  const plate = PLAYABLE.find((e) => e.kind === "plate");
  const lines = PLAYABLE.find((e) => e.id === "other-stocks");
  const fitsOf = (text) => {
    const t = C.parse(text);
    expect(t.error, text.slice(0, 40)).toBeUndefined();
    return { t, fits: new Map(PLAYABLE.map((e) => [e.id, C.plan(e, t, {})])) };
  };
  for (const text of [FILES["count.csv"], "height_cm\n170\n182\n165\n170\n199\n158\n175\n", "value\n3.2\n4.1\n5.0\n2.2\n"]) {
    const { t, fits } = fitsOf(text);
    expect(t.profile[0]).toMatchObject({ type: "number", id: false });
    for (const from of [HERO, plate, lines]) expect(C.land(PLAYABLE, fits, t, from)?.id, `${t.names[0]} from ${from.id}`).toBe("other-diamonds");
    expect(fits.get("other-diamonds").pick).toEqual({ value: t.names[0] });
  }
  // A column called id stays an id: no chart draws it (the page says so).
  const ids = fitsOf("id\n1\n2\n3\n4\n5\n6\n7\n");
  expect(C.land(PLAYABLE, ids.fits, ids.t, HERO)).toBe(null);
  expect(C.parse("name\nA\nB\n").error).toBe("nochart");
  expect(C.parse(JUNK).error).toBe("junk");
  // The six-row file, the same with rain 0, 0, 2, 0, 2, 8 (three values: rain_mm names a
  // unit), 60 days, 40 weeks: the line chart from anywhere, one line of the first measure.
  const SIX3 = "date,temp_c,rain_mm\n2026-01-01,3.1,0\n2026-01-02,4.0,0\n2026-01-03,2.2,2\n2026-01-04,5.5,0\n2026-01-05,6.1,2\n2026-01-06,1.0,8\n";
  for (const [text, value] of [[SIX, "temp_c"], [SIX3, "temp_c"], [FILES["daily.csv"], "temp_c"], [FILES["weekly.csv"], "sales"]]) {
    const { t, fits } = fitsOf(text);
    for (const from of [HERO, plate, lines]) {
      const to = C.land(PLAYABLE, fits, t, from);
      expect(to && to.id, `${t.names.join(",")} (${t.rows} rows) from ${from.id}`).toBe("other-stocks");
      expect(fits.get(to.id).pick).toEqual({ date: "date", series: null, value });
    }
    for (const [id, pl] of fits) {
      if (!pl.fields) continue;
      for (const [f, x] of Object.entries(pl.fields)) {
        if (String(x.spec.type).split("|").includes("label")) expect(x.col, `${id} ${f}`).not.toBe("rain_mm");
      }
    }
  }
  // Dates that repeat across a column keep it as the series (the stocks, by symbol).
  const st = fitsOf(FILES["stocks.csv"]);
  expect(st.fits.get("other-stocks").pick).toEqual({ date: "date", series: "symbol", value: "price" });
  // The line chart's code shortens its date labels, so days and weeks do not collide.
  const { t, fits } = fitsOf(FILES["daily.csv"]);
  const template = readFileSync(join(OUT, "matplotlib-demo", lines.roles.script), "utf8");
  const { code } = C.build(fits.get("other-stocks"), t, lines, template, "daily.csv");
  expect(code).toContain("ax.xaxis.set_major_formatter(mdates.ConciseDateFormatter(ax.xaxis.get_major_locator()))  # your data: short date labels");
  expect(code).not.toContain('"series": src[');
  // Rows one per time, in no order (taxi rides): from the Atlas, the line chart, no
  // series, the rows sorted by date before the template joins them.
  for (const [name, date] of [["taxis.csv", "pickup"], ["seattle_weather.csv", "date"]]) {
    const f = fitsOf(FILES[name]);
    const to = C.land(PLAYABLE, f.fits, f.t, plate);
    expect(to && to.id, name).toBe("other-stocks");
    expect(f.fits.get("other-stocks").pick).toMatchObject({ date, series: null });
    const built = C.build(f.fits.get("other-stocks"), f.t, lines, template, name).code;
    expect(built).toContain('df = df.sort_values("date")  # in date order');
  }
  // Repeated dates are averaged by the groupby, which sorts them: no second sort.
  const rep = fitsOf("date,value\n2026-01-02,1\n2026-01-01,3\n2026-01-02,2\n");
  const repCode = C.build(rep.fits.get("other-stocks"), rep.t, lines, template, "rep.csv").code;
  expect(repCode).toContain('df = df.groupby(["series", "date"], as_index=False)');
  expect(repCode).not.toContain('df = df.sort_values("date")');
});

// The same, live: dates dropped on the hero draw the line chart (one line, short date
// labels), a second dated file stays on it, one column of numbers moves to the histogram,
// and one column of text is refused in the words the page already has.
test("desktop: dates draw the line chart with short date labels; one number column draws a histogram", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 180000);
  const { ctx, page, errors } = await open(browser, DESKTOP);
  await page.evaluate(() => window.Playground.ensureLive("test"));
  await page.waitForFunction(() => document.documentElement.dataset.live === "1", null, { timeout: LIVE_MS });
  for (const name of ["weekly.csv", "daily.csv"]) {
    await nextDraw(page, "other-stocks");
    await drag(page, name, FILES[name]);
    await release(page);
    const d = await drawn(page);
    expect(d.ok, `${name}: ${d.error}`).toBe(true);
    expect(d.entry).toBe("other-stocks");
    expect(d.counts.ERROR).toBe(0);
    const code = await page.evaluate(() => window.Playground.text("skill"));
    expect(code).toContain('"date": pd.to_datetime(src["date"], errors="coerce")');
    expect(code).toContain("# no series column chosen: one");
    expect(code).toContain("mdates.ConciseDateFormatter(");
    await expect(page.locator("#od-map .od-msg")).toBeHidden();
    await shot(page, `dates-${name.replace(".csv", "")}`);
  }
  await nextDraw(page, "other-diamonds");
  await drag(page, "count.csv", FILES["count.csv"]);
  await release(page);
  const h = await drawn(page);
  expect(h.ok, h.error).toBe(true);
  expect(h.entry).toBe("other-diamonds");
  expect(h.counts.ERROR).toBe(0);
  expect(h.counts.WARN).toBe(0); // the median label clear of a bin that reaches the top
  const code = await page.evaluate(() => window.Playground.text("skill"));
  expect(code).toContain('df = pd.DataFrame({"value": src["n"]}).dropna()');
  expect(code).toContain('"Distribution of N"');
  await expect(page.locator("#od-map .od-file")).toHaveText("count.csv · 24 rows");
  await shot(page, "one-number-column");
  await page.evaluate(() => window.OwnData.useText("name\nA\nB\n", "names.csv"));
  await expect(page.locator("#od-map .od-msg")).toHaveText("No chart here can draw this file.");
  expect(await page.evaluate(() => window.Playground.entry().id)).toBe("other-diamonds");
  expect(errors).toEqual([]);
  await ctx.close();
});

// The same file dropped on the Atlas before Python starts and after: the same chart, the
// same columns, drawn, the title naming them.
test("atlas: a name-and-numbers file lands on ranked bars, cold or live, and draws", async ({ browser }) => {
  test.setTimeout(2 * LIVE_MS + 120000);
  const landed = [];
  for (const live of [false, true]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.goto(PATH);
    await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
    await page.evaluate(() => window.Playground.ready());
    expect((await page.evaluate(() => window.Playground.entry())).kind).toBe("plate");
    if (live) {
      await page.evaluate(() => window.Playground.ensureLive("test"));
      await page.waitForFunction(() => document.documentElement.dataset.live === "1", null, { timeout: LIVE_MS });
    }
    expect(await page.evaluate(() => window.Playground.isLive())).toBe(live);
    // The next skill.py draw of a chart other than the plate (a cold start draws once
    // Python is up; a late draw of the plate itself is not the file's).
    await page.evaluate((ms) => {
      const plate = window.Playground.entry().id;
      window.__draw = new Promise((res) => {
        const offs = [];
        const done = (x) => { offs.forEach((f) => f()); res(x); };
        const mine = (r) => r.script === "skill" && r.entry !== plate;
        offs.push(window.Playground.on("result", (r) => { if (mine(r)) done({ ok: true, entry: r.entry, counts: r.counts }); }));
        offs.push(window.Playground.on("error", (r) => { if (mine(r)) done({ ok: false, entry: r.entry, error: r.error.message }); }));
        setTimeout(() => done({ ok: false, error: `no draw within ${ms} ms` }), ms);
      });
    }, LIVE_MS);
    await drag(page, "my.csv", FILES["my.csv"]);
    await release(page);
    await expect(page.locator("#playground")).toHaveAttribute("data-shelf", "everyday");
    await expect.poll(() => page.evaluate(() => window.Playground.text("skill"))).toContain("# --- your data: my.csv, 5 rows");
    const at = await page.evaluate(() => ({ entry: window.Playground.entry().id, pick: window.OwnData.fits().get(window.Playground.entry().id).pick }));
    landed.push(at);
    const code = await page.evaluate(() => window.Playground.text("skill"));
    expect(code).toContain('"category": src["city"], "value": src["visitors"]');
    expect(code).toContain('"Visitors by City"');
    const d = await drawn(page);
    expect(d.ok, d.error).toBe(true);
    expect(d.entry).toBe(at.entry);
    expect(d.counts.ERROR).toBe(0);
    if (SHOTS && !live) {
      mkdirSync(SHOTS, { recursive: true });
      await page.waitForFunction(() => !document.querySelector("#out").classList.contains("od-wait"));
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(SHOTS, "owndata-atlas-names-and-numbers.png") });
    }
    expect(errors).toEqual([]);
    await ctx.close();
  }
  expect(landed[0]).toEqual({ entry: "P1-femto", pick: { category: "city", value: "visitors" } });
  expect(landed[1]).toEqual(landed[0]);
});

test("desktop: a 130,000-row file with an id of distinct values is mapped and drawn", async ({ browser }) => {
  test.setTimeout(LIVE_MS + 120000);
  const { ctx, page, errors } = await open(browser, DESKTOP);
  const hero = await page.evaluate(() => window.Playground.entry().id);
  await nextDraw(page);
  await drag(page, "ids.csv", IDS);
  await release(page);
  const r = await drawn(page);
  expect(r.ok, r.error).toBe(true);
  expect(r.counts.ERROR).toBe(0);
  expect(r.entry).toBe(hero);
  await expect(page.locator("#od-map .od-file")).toHaveText("ids.csv · 130,000 rows");
  await expect(page.locator("#od-map .od-msg")).toBeHidden();
  const code = await page.evaluate(() => window.Playground.text("skill"));
  expect(code).toContain("# --- your data: ids.csv, 130,000 rows");
  expect(code).toContain('df = df.nlargest(15, "value")  # the 15 largest, of 130000');
  expect(errors).toEqual([]);
  await ctx.close();
});
