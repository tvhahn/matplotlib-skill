// Your own data (owndata.js, move 3 of docs/specs/2026-12-21-playground-alive/plan.md), in a
// real browser with real Pyodide. Files are the repo's public datasets dropped on charts they
// were not made for, plus small hand-made ones (two columns, missing values, a wide numeric
// table, semicolons with decimal commas, quoted tab-separated, junk).
//   cd demo && DEMO_OUT=<build dir> npx playwright test tests/owndata.spec.mjs
// (playwright.config.mjs testMatch must include owndata.spec.mjs.)
// OWNDATA_SHOTS=<dir> also writes the review screenshots (overlay, mapper, result at 1440x900
// and 390x844) there, e.g. docs/specs/2026-12-21-playground-alive/screens.
import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = join(DEMO, "..");
const OUT = process.env.DEMO_OUT || join(DEMO, "dist");
const SHOTS = process.env.OWNDATA_SHOTS || "";
const PATH = "/matplotlib-demo/";
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
const LIVE_MS = 180000;
const manifest = JSON.parse(readFileSync(join(OUT, "matplotlib-demo", "manifest.json"), "utf8"));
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
};
for (const f of ["tips.csv", "penguins.csv", "mpg.csv", "gapminder.csv", "stocks.csv", "iowa_electricity.csv", "titanic.csv"]) FILES[f] = pub(f);
// Shapes no public table has: predictions (confusion matrix, calibration), named
// min/max/avg columns (the lollipop), long labels (kept off charts with labels along x).
for (const f of ["global_temp.csv", "fmri.csv"]) FILES[f] = pub(f);
const pre = (rel) => readFileSync(join(REPO, "data", "raw", "precomputed", rel), "utf8");
FILES["penguins_predictions.csv"] = pre("p13/penguins_predictions.csv");
FILES["breast_cancer_predictions.csv"] = pre("p13/breast_cancer_predictions.csv");
FILES["glue.csv"] = pre("p5/glue.csv");
const JUNK = Buffer.from(Array.from({ length: 3000 }, (_, i) => (i * 7919 + 13) % 256)).toString("latin1");

function watch(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
async function open(browser, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto(PATH);
  await page.waitForFunction(() => !!window.Playground && !!window.OwnData);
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
  // .npz charts and charts the file cannot fill are dimmed.
  for (const g of ["P6-decision-boundary", "P9-pr-roc", "P3-time-series"]) {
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
    const must = { "penguins_predictions.csv": "P13-penguins", "breast_cancer_predictions.csv": "P13-cancer", "glue.csv": "P5-classifiers", "global_temp.csv": "P3-temp", "fmri.csv": "P12-fmri" }[name];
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
