// G3: real Pyodide (npm pyodide@314.0.8 in Node), shipped files only.
// Mirrors worker.js: loads matplotlib + pandas, unpacks the shipped seaborn bundle,
// imports the shipped runtime.py + check_figure.py, writes the skill's fonts into the
// repo mirror (/repo), then renders every pattern entry x variant and every atlas plate
// and compares against the native build (counts, and pixels per R4). Plates: the
// shipped script must be the plate file byte for byte, its checker findings and PNG size
// equal the native ones, its text be drawn with the same font files as natively (and
// with Source Sans or Serif where the plate asks for them), its PNG pass the raster
// rule against the native PNG (PLATE_RULES: a looser rule where one is justified),
// where the page offers the SVG download, its SVG be within 2 % of the native size, and
// the shipped static picture (shown until the live draw replaces it) be the live draw:
// the static rule (STATIC_*) below.
//
//   node demo/tests/headless.mjs            # G3
//   node demo/tests/headless.mjs --recon    # also R3: PDF, SVG, in-memory zip
//   G3_DIST=<out> node demo/tests/headless.mjs   # a build made with --out <out>
//   G3_ONLY=slug,slug ...                        # only these plates (patterns skipped)
import { loadPyodide } from "pyodide";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_DIR = join(DEMO, "..");
const DIST = process.env.G3_DIST ? resolve(process.env.G3_DIST) : join(DEMO, "dist");
const SHIP = join(DIST, "matplotlib-demo");
// Native renders: demo/.cache/native for demo/dist, .cache/builds/<hash>/native for --out.
const NATIVE = DIST === join(DEMO, "dist") ? join(DEMO, ".cache", "native")
  : join(DEMO, ".cache", "builds", createHash("sha256").update(DIST).digest("hex").slice(0, 12), "native");
const ONLY = process.env.G3_ONLY ? new Set(process.env.G3_ONLY.split(",")) : null;
const OUT = join(DEMO, ".cache", "pyodide");
const RECON = process.argv.includes("--recon");
// R4 threshold, set from the measured P1 x FEMTO parity (see docs/site-recon.md).
// Measured Dec 10, 2026: same dimensions; text antialiasing and 1-px line snapping differ.
// before: mean 1.43, 1.9% of pixels; skill: mean 0.17, 1.0%. Thresholds = measured + margin.
const MAX_MEAN_ABS_DIFF = 2.0; // 0-255 scale, mean over all pixels and channels
// Dec 10, 2026, four patterns: dense thin marks (P3's 146 bars, P7's cell borders) reach
// 4.5 % of pixels differing at mean <= 1.5, and P5's tight bbox rounds 1 px narrower in
// Pyodide. The SVGs stay byte-identical, so the threshold moved to 6 % and a 1-px size
// difference is compared on the overlapping area.
const MAX_PIXELS_DIFFERING = 0.06; // fraction of pixels with any channel difference
const SLOW_MS = 5000;
// The static rule: a plate's shipped static picture (variants.skill.prerender, a WebP made
// from the native PNG: buildlib.plates.picture) against the Pyodide draw resized (LANCZOS)
// to the picture's size: mean absolute difference (0-255, all pixels and channels) at most
// STATIC_MAX_MEAN, and at most STATIC_MAX_OFF of the pixels with a channel off by more
// than STATIC_OFF. Lossy encoding moves almost every pixel a little (95 % of pixels differ
// at JPEG q86), so a pixel counts only beyond STATIC_OFF. Measured Dec 23, 2026 (WebP q85,
// 1100 px, all 29 plates): worst mean 2.63 (ship-tracks), worst share 0.84 % (cycle-plot).
// A real change fails: the skill's own atlas jpgs (made with matplotlib 3.11.2, whose line
// spacing differs: the titles' leading among it) against these Pyodide draws give mean
// 3.61 to 8.62 and 2.14 % to 6.00 % of pixels off (28 plates; calendar-tiles' jpg is a
// pixel shorter, so its size already fails). `static_control` in the output repeats that
// for unit-chart and spotlight-stack on every run (Dec 23: 8.65 and 5.57 %, 8.12 and
// 5.95 %): recorded, not a gate, since it holds only while the skill's jpgs come from
// another matplotlib. G2 holds the picture to the native PNG with the same rule
// (test_demo_parity.py STATIC_*).
const STATIC_OFF = 32;
const STATIC_MAX_MEAN = 3.5;
const STATIC_MAX_OFF = 0.015;
const STATIC_CONTROL = ["unit-chart", "spotlight-stack"];
// Measured Dec 10, 2026: P9's figure comes out 0.09 pt narrower in Pyodide, so its SVG is
// not byte-identical and the legend covers a few points fewer (2796 vs 2802). It does so
// also as the first render of a fresh Pyodide session, so it is not state left by other
// runs; the cause is not isolated (P9 is the only entry using fig.tight_layout with
// mathtext panel titles, but that is a correlation, not a test). Counts and severities match; the raster rule holds
// (mean <= 0.52, <= 2.8 % of pixels). These entries are held to the raster rule and to
// issue messages equal up to the numbers in them; every other SVG pre-render must be
// byte-identical.
const LAYOUT_DRIFT = new Set(["P9-cancer", "P9-titanic", "P9-penguins"]);
const noNumbers = (issues) => JSON.stringify(issues.map((i) => [i.severity, i.message.replace(/\d+/g, "#")]));

process.on("uncaughtException", (e) => { console.error("UNCAUGHT:", String(e && (e.stack || e.message) || e).slice(0, 4000)); process.exit(1); });
process.on("unhandledRejection", (e) => { console.error("UNHANDLED:", String(e && (e.stack || e.message) || e).slice(0, 4000)); process.exit(1); });
const manifest = JSON.parse(readFileSync(join(SHIP, "manifest.json"), "utf8"));
const shipped = (rel) => {
  const buf = readFileSync(join(SHIP, rel));
  const want = manifest.files[rel];
  const got = createHash("sha256").update(buf).digest("hex");
  if (want !== got) throw new Error(`${rel}: sha256 differs from manifest`);
  return buf;
};

const t0 = performance.now();
const pyodide = await loadPyodide({ stdout: () => {}, stderr: () => {} });
const tRuntime = performance.now() - t0;
await pyodide.loadPackage(["matplotlib", "pandas"], { messageCallback: () => {} });
const tPackages = performance.now() - t0 - tRuntime;
const bundle = JSON.parse(shipped(manifest.seaborn_bundle.path).toString("utf8"));
const site = pyodide.runPython("import sysconfig; sysconfig.get_paths()['purelib']");
for (const [path, text] of Object.entries(bundle.files)) {
  const full = `${site}/${path}`;
  pyodide.FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
  pyodide.FS.writeFile(full, text);
}
pyodide.FS.mkdirTree("/home/pyodide/demo");
for (const f of ["runtime.py", "check_figure.py"]) pyodide.FS.writeFile(`/home/pyodide/demo/${f}`, shipped(`py/${f}`));
pyodide.runPython("import sys; sys.path.insert(0, '/home/pyodide/demo'); import runtime");
const tw = performance.now();
pyodide.runPython("runtime.warmup()");
const tWarm = performance.now() - tw;
const versions = JSON.parse(pyodide.runPython("import json; json.dumps(runtime.versions())"));
// The skill's fonts in the repo mirror, as worker.js writes them at init.
const REPO = "/repo";
const putRepo = (rel, data) => {
  const full = `${REPO}/${rel}`;
  pyodide.FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
  pyodide.FS.writeFile(full, data);
};
const tf = performance.now();
for (const f of (manifest.plates?.fonts?.files || []).filter((x) => x.repo_path.endsWith(".ttf"))) putRepo(f.repo_path, shipped(f.url));
pyodide.FS.mkdirTree(`${REPO}/figures`);
const tFonts = performance.now() - tf;

pyodide.runPython(`
import io, json, zipfile
import numpy as np
from matplotlib import image as mpimg

def _b(x):
    return x.to_bytes() if hasattr(x, "to_bytes") else x

def parity(native_png, live_png):
    native_png, live_png = _b(native_png), _b(live_png)
    a = mpimg.imread(io.BytesIO(native_png), format="png")
    b = mpimg.imread(io.BytesIO(live_png), format="png")
    if a.shape != b.shape:
        if max(abs(x - y) for x, y in zip(a.shape[:2], b.shape[:2])) > 1:
            return {"same_size": False, "native": list(a.shape), "live": list(b.shape)}
        h, w = min(a.shape[0], b.shape[0]), min(a.shape[1], b.shape[1])
        a, b = a[:h, :w], b[:h, :w]
    d = np.abs(a.astype(np.float64) - b.astype(np.float64)) * 255
    return {"same_size": True, "shape": list(a.shape), "identical": bool((d == 0).all()),
            "mean_abs_diff": float(d.mean()), "max_abs_diff": float(d.max()),
            "pixels_differing": float((d.max(axis=-1) > 0).mean())}

def static_parity(picture, live_png, off):
    from PIL import Image
    pic = Image.open(io.BytesIO(_b(picture))).convert("RGB")
    live = Image.open(io.BytesIO(_b(live_png))).convert("RGB")
    W, H = live.size
    aspect_ok = pic.size[1] == round(H * pic.size[0] / W)
    live = live.resize(pic.size, Image.Resampling.LANCZOS)
    d = np.abs(np.asarray(pic, np.int16) - np.asarray(live, np.int16))
    return {"size": list(pic.size), "format": Image.open(io.BytesIO(_b(picture))).format,
            "aspect_ok": bool(aspect_ok), "mean_abs_diff": round(float(d.mean()), 3),
            "pixels_off": round(float((d.max(axis=-1) > off).mean()), 5)}

def zip_probe(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, _b(data))
    raw = buf.getvalue()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names = z.namelist(); ok = z.testzip() is None
    return {"bytes": len(raw), "names": names, "testzip_ok": ok}
`);

const results = [];
let failed = false;
mkdirSync(OUT, { recursive: true });
// Every playground entry, .npz ones included. data_as may be a nested path (P9), and
// the data is staged again before every run because an adapter may rewrite data.csv.
const PLAYABLE = manifest.entries.filter((e) => e.playground !== false && e.kind !== "plate" && !ONLY);
const PLATES = manifest.entries.filter((e) => e.kind === "plate" && (!ONLY || ONLY.has(e.id)));
const stage = (workdir, e, data) => {
  const full = `${workdir}/${e.data_as}`;
  pyodide.FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
  pyodide.FS.writeFile(full, data);
};
for (const e of PLAYABLE) {
  const data = shipped(e.data);
  for (const [variant, v] of Object.entries(e.variants)) {
    const workdir = `/home/pyodide/work/${e.id}`;
    pyodide.FS.mkdirTree(workdir);
    stage(workdir, e, data);
    const code = shipped(v.script).toString("utf8");
    const formats = RECON ? ["png", "svg", "pdf"] : ["png", "svg"];
    const t = performance.now();
    const res = pyodide.globals.get("runtime").render(code, workdir, `${e.id}-${variant}.py`, pyodide.toPy(formats));
    const wall = performance.now() - t;
    const out = res.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
    res.destroy();
    const png = out.files.png;
    writeFileSync(join(OUT, `${e.id}-${variant}.png`), png);
    const native = new Uint8Array(readFileSync(join(NATIVE, `${e.id}-${variant}.png`)));
    const par = pyodide.globals.get("parity")(native, png).toJs({ dict_converter: Object.fromEntries });
    const countsEqual = JSON.stringify(out.counts) === JSON.stringify(v.counts);
    const issuesExact = JSON.stringify(out.issues) === JSON.stringify(v.issues);
    const drift = LAYOUT_DRIFT.has(e.id);
    const issuesEqual = issuesExact || (drift && noNumbers(out.issues) === noNumbers(v.issues));
    const parityOk = par.same_size && par.mean_abs_diff <= MAX_MEAN_ABS_DIFF && par.pixels_differing <= MAX_PIXELS_DIFFERING;
    // Vector output must match the shipped pre-render byte for byte where the pre-render
    // is an SVG (prerender_kind "svg"); PNG pre-renders rely on the raster rule above.
    if (process.env.G3_DUMP) writeFileSync(join(OUT, `${e.id}-${variant}.svg`), out.files.svg);
    const svgIdentical = e.prerender_kind !== "svg" || drift ||
      createHash("sha256").update(out.files.svg).digest("hex") === manifest.files[v.prerender];
    const row = { entry: e.id, variant, prerender_kind: e.prerender_kind, data_kind: e.data_kind, counts: out.counts, counts_equal_native: countsEqual,
      issues_equal_native: issuesEqual, live_issues: issuesExact ? undefined : out.issues, layout_drift: drift || undefined, svg_identical_to_prerender: svgIdentical, size_px: out.size_px, parity: par, parity_ok: parityOk,
      render_ms: out.ms, inspect_ms: out.inspect_ms, wall_ms: Math.round(wall), slow: wall > SLOW_MS,
      png_bytes: png.length };
    if (RECON) {
      const svg = out.files.svg, pdf = out.files.pdf;
      row.r3 = {
        svg_bytes: svg.length, svg_ok: Buffer.from(svg).toString("utf8").includes("<svg"),
        pdf_bytes: pdf.length, pdf_ok: Buffer.from(pdf.subarray(0, 5)).toString() === "%PDF-",
        zip: pyodide.globals.get("zip_probe")(pyodide.toPy({ "chart.py": code, "data.csv": data.toString("utf8"),
          "chart.png": png, "chart.pdf": pdf })).toJs({ dict_converter: Object.fromEntries }),
      };
      writeFileSync(join(OUT, `${e.id}-${variant}.pdf`), pdf);
      writeFileSync(join(OUT, `${e.id}-${variant}.svg`), svg);
    }
    if (!countsEqual || !issuesEqual || !parityOk || !svgIdentical || png.length === 0) failed = true;
    results.push(row);
  }
}
// Atlas plates, as written, in the repo mirror; scipy loaded the first time one needs it.
// PLATE_RULES: per-plate raster rules where the default does not hold, with the reason.
const PLATE_RULES = {};
const plates = [];
const staticControl = [];
const tScipy = {};
for (const e of PLATES) {
  const code = shipped(e.variants.skill.script);
  const original = readFileSync(join(REPO_DIR, e.run_path));
  const byteForByte = Buffer.compare(code, original) === 0;
  for (const need of e.needs || []) {
    if (tScipy[need] === undefined) {
      const t = performance.now();
      await pyodide.loadPackage([need], { messageCallback: () => {} });
      tScipy[need] = Math.round(performance.now() - t);
    }
  }
  for (const f of e.data_files) putRepo(f.repo_path, shipped(f.url));
  const t = performance.now();
  const res = pyodide.globals.get("runtime").render_plate(code.toString("utf8"), REPO, e.run_path);
  const wall = performance.now() - t;
  const out = res.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
  res.destroy();
  if (!out.ok) {
    failed = true;
    plates.push({ plate: e.id, ok: false, error: out.error });
    continue;
  }
  const v = e.variants.skill;
  const png = out.files.png;
  writeFileSync(join(OUT, `${e.id}-skill.png`), png);
  const native = new Uint8Array(readFileSync(join(NATIVE, `${e.id}-skill.png`)));
  const par = pyodide.globals.get("parity")(native, png).toJs({ dict_converter: Object.fromEntries });
  const rule = PLATE_RULES[e.id] || { mean_abs_diff: MAX_MEAN_ABS_DIFF, pixels_differing: MAX_PIXELS_DIFFERING };
  const parityOk = par.same_size && par.mean_abs_diff <= rule.mean_abs_diff && par.pixels_differing <= rule.pixels_differing;
  const countsEqual = JSON.stringify(out.counts) === JSON.stringify(v.counts);
  const issuesEqual = JSON.stringify(out.issues) === JSON.stringify(v.issues);
  const sizeEqual = JSON.stringify(out.size_px) === JSON.stringify(e.png.size_px);
  const fontsEqual = JSON.stringify(out.fonts) === JSON.stringify(e.fonts);
  const asksSource = /Source (Sans|Serif)/.test(code.toString("utf8"));
  const sourceDrawn = out.fonts.some((f) => /^SourceS(ans|erif)/.test(f));
  const fontsOk = fontsEqual && (!asksSource || sourceDrawn);
  // SVG download (offered where e.svg): the same figure, saved by the page as SVG.
  let svg;
  if (e.svg) {
    const r2 = pyodide.globals.get("runtime").render_plate(code.toString("utf8"), REPO, e.run_path, pyodide.toPy(["png", "svg"]), false);
    const o2 = r2.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
    r2.destroy();
    const bytes = o2.ok && o2.files.svg ? o2.files.svg.length : 0;
    const head = bytes ? Buffer.from(o2.files.svg.subarray(0, 200)).toString("utf8") : "";
    svg = { bytes, native_bytes: e.svg_bytes, ok: bytes > 0 && head.includes("<svg") && Math.abs(bytes - e.svg_bytes) <= 0.02 * e.svg_bytes };
  }
  // The static picture the page shows before the live draw, against that draw.
  const stat = pyodide.globals.get("static_parity")(new Uint8Array(shipped(v.prerender)), png, STATIC_OFF).toJs({ dict_converter: Object.fromEntries });
  stat.ok = stat.aspect_ok && JSON.stringify(stat.size) === JSON.stringify(v.size_px) &&
    stat.mean_abs_diff <= STATIC_MAX_MEAN && stat.pixels_off <= STATIC_MAX_OFF;
  if (STATIC_CONTROL.includes(e.id)) {
    const jpg = new Uint8Array(readFileSync(join(REPO_DIR, "skills/matplotlib/atlas", `${e.id}.jpg`)));
    const c = pyodide.globals.get("static_parity")(jpg, png, STATIC_OFF).toJs({ dict_converter: Object.fromEntries });
    staticControl.push({ plate: e.id, skill_jpg: c, would_fail: !(c.mean_abs_diff <= STATIC_MAX_MEAN && c.pixels_off <= STATIC_MAX_OFF) });
  }
  const ok = byteForByte && countsEqual && issuesEqual && sizeEqual && fontsOk && parityOk && stat.ok && png.length > 0 && (!svg || svg.ok);
  if (!ok) failed = true;
  plates.push({ plate: e.id, ok, byte_for_byte: byteForByte, counts: out.counts, counts_equal_native: countsEqual,
    issues_equal_native: issuesEqual, live_issues: issuesEqual ? undefined : out.issues,
    size_px: out.size_px, size_equal_native: sizeEqual, fonts: out.fonts, fonts_equal_native: fontsEqual,
    native_fonts: fontsEqual ? undefined : e.fonts, source_fonts: sourceDrawn, parity: par, rule, parity_ok: parityOk, static: stat,
    render_ms: out.ms, inspect_ms: out.inspect_ms, wall_ms: Math.round(wall), png_bytes: png.length, needs: e.needs, svg });
  console.error(`plate ${e.id}: ${ok ? "ok" : "FAIL"} ${Math.round(wall)} ms; static mean ${stat.mean_abs_diff}, off ${(stat.pixels_off * 100).toFixed(2)} %`);
}

// Presets: the edited skill scripts give the same checker counts in Pyodide as natively.
const presets = [];
for (const e of PLAYABLE) {
  const workdir = `/home/pyodide/work/${e.id}`;
  for (const pr of e.presets || []) {
    stage(workdir, e, shipped(e.data));
    let code = shipped(e.variants.skill.script).toString("utf8");
    for (const ed of pr.edits) code = code.replace(ed.old, ed.new);
    const res = pyodide.globals.get("runtime").render(code, workdir, `${e.id}-skill.py`);
    const out = res.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
    res.destroy();
    const ok = out.ok && JSON.stringify(out.counts) === JSON.stringify(pr.counts);
    if (!ok) failed = true;
    presets.push({ entry: e.id, preset: pr.id, counts: out.counts, expected: pr.counts, ok });
  }
}
// Plate presets (the "Try" chips), applied as the page applies them (first match), give
// the native counts; the four "run" plates' presets are left to the build (minutes here).
for (const e of PLATES) {
  if (e.live === "run") continue;
  for (const pr of e.presets || []) {
    for (const f of e.data_files) putRepo(f.repo_path, shipped(f.url));
    let code = shipped(e.variants.skill.script).toString("utf8");
    for (const ed of pr.edits) code = code.replace(ed.old, () => ed.new);
    const res = pyodide.globals.get("runtime").render_plate(code, REPO, e.run_path);
    const out = res.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
    res.destroy();
    const ok = out.ok && JSON.stringify(out.counts) === JSON.stringify(pr.counts);
    if (!ok) failed = true;
    presets.push({ entry: e.id, preset: pr.id, counts: out.counts, expected: pr.counts, ok, error: out.ok ? undefined : out.error });
  }
}
// The proof control: the skill's proof.py, shipped as is, builds a sheet in Pyodide.
let proofCheck = null;
{
  const e = manifest.entries.find((x) => x.id === "climate-poster");
  pyodide.FS.writeFile("/home/pyodide/demo/proof.py", shipped("py/proof.py"));
  for (const f of e.data_files) putRepo(f.repo_path, shipped(f.url));
  pyodide.globals.get("runtime").render_plate.callKwargs(shipped(e.variants.skill.script).toString("utf8"), REPO, e.run_path, { keep: "climate-poster/skill" }).destroy();
  const t = performance.now();
  const res = pyodide.globals.get("runtime").proof_sheet("climate-poster/skill");
  const out = res.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
  res.destroy();
  const ok = out.ok && out.size_px[0] === 1500 && out.numbers.length > 0;
  if (!ok) failed = true;
  proofCheck = { ok, size_px: out.size_px, numbers: out.numbers && out.numbers.length, ms: out.ms, wall_ms: Math.round(performance.now() - t), error: out.error };
  console.error(`proof sheet: ${ok ? "ok" : "FAIL"} ${proofCheck.wall_ms} ms`);
}
// A failing script comes back as a structured error with the user's line number.
pyodide.FS.mkdirTree("/home/pyodide/work"); // not made yet when G3_ONLY skips the patterns
const errRes = pyodide.globals.get("runtime").render("x = 1\ny = undefined_name\n", "/home/pyodide/work", "user.py");
const errOut = errRes.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
errRes.destroy();
const errorOk = errOut.ok === false && errOut.error.line === 2 && errOut.error.type === "NameError";
if (!errorOk) failed = true;
// The service worker's pins (catalog pyodide_files, carried in the manifest): each is the
// sha256 of the same file in the npm package this gate runs, the bytes jsDelivr serves.
const pyodideDir = dirname(createRequire(import.meta.url).resolve("pyodide/pyodide.js"));
const pins = Object.entries(manifest.pyodide_files || {}).map(([f, want]) => {
  const got = createHash("sha256").update(readFileSync(join(pyodideDir, f))).digest("hex");
  return { file: f, ok: got === want };
});
const pinsOk = pins.length === 5 && pins.every((p) => p.ok);
if (!pinsOk) failed = true;
console.error(`pyodide pins: ${pinsOk ? "ok" : "FAIL"} ${pins.filter((p) => p.ok).length}/${pins.length}`);
const summary = {
  pyodide: pyodide.version, versions, thresholds: { mean_abs_diff: MAX_MEAN_ABS_DIFF, pixels_differing: MAX_PIXELS_DIFFERING,
    static: { off: STATIC_OFF, mean_abs_diff: STATIC_MAX_MEAN, pixels_off: STATIC_MAX_OFF } },
  timings_ms: { runtime: Math.round(tRuntime), packages: Math.round(tPackages), warmup: Math.round(tWarm),
    fonts_to_fs: Math.round(tFonts), load_packages: tScipy },
  results, plates, static_control: staticControl, presets, proof: proofCheck, error_case: { ok: errorOk, error: errOut.error }, pyodide_pins: pins, pass: !failed,
};
writeFileSync(join(DEMO, ".cache", ONLY || process.env.G3_DIST ? "g3-partial.json" : "g3.json"), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
console.log(failed ? "G3 FAIL" : "G3 PASS");
process.exit(failed ? 1 : 0);
