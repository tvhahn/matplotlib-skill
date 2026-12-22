// Python worker: loads Pyodide from jsDelivr, unpacks the vendored seaborn bundle,
// and renders chart scripts with the shipped runtime.py + check_figure.py.
// Created from a blob: URL by app.js so it inherits the page's CSP; every relative
// path is therefore resolved against `base`, the page URL passed in "init".
"use strict";

let pyodide = null;
let base = null;
const dataCache = new Map();

const post = (msg, transfer) => self.postMessage(msg, transfer || []);
const now = () => performance.now();

async function stage(key, label, fn) {
  const t0 = now();
  post({ type: "progress", key, label, state: "start" });
  const out = await fn();
  post({ type: "progress", key, label, state: "done", ms: Math.round(now() - t0) });
  return out;
}

async function fetchOk(url, as) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return as === "json" ? r.json() : as === "bytes" ? new Uint8Array(await r.arrayBuffer()) : r.text();
}

async function init(msg) {
  base = msg.base;
  const cdn = msg.pyodide_cdn;
  const t0 = now();
  await stage("runtime", "Python runtime (about 12 MB)", async () => {
    importScripts(cdn + "pyodide.js");
    pyodide = await loadPyodide({ indexURL: cdn, stdout: () => {}, stderr: () => {} });
  });
  await stage("packages", "numpy, pandas, matplotlib (about 17 MB)", () =>
    pyodide.loadPackage(["matplotlib", "pandas"], { messageCallback: () => {} }));
  await stage("seaborn", "seaborn 0.13.2 (vendored)", async () => {
    const bundle = await fetchOk(new URL(msg.seaborn, base).href, "json");
    const site = pyodide.runPython("import sysconfig; sysconfig.get_paths()['purelib']");
    for (const [path, text] of Object.entries(bundle.files)) {
      const full = `${site}/${path}`;
      pyodide.FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
      pyodide.FS.writeFile(full, text);
    }
  });
  await stage("code", "The skill's checker and the demo runtime", async () => {
    pyodide.FS.mkdirTree("/home/pyodide/demo");
    for (const f of ["runtime.py", "check_figure.py"]) {
      pyodide.FS.writeFile(`/home/pyodide/demo/${f}`, await fetchOk(new URL(`py/${f}`, base).href));
    }
    pyodide.runPython("import sys; sys.path.insert(0, '/home/pyodide/demo'); import runtime");
  });
  await stage("fonts", "Font cache and seaborn import", () => pyodide.runPythonAsync("runtime.warmup()"));
  const versions = pyodide.runPython("import json, runtime; json.dumps(runtime.versions())");
  post({ type: "ready", versions: JSON.parse(versions), pyodide: pyodide.version, ms: Math.round(now() - t0) });
}

async function render(msg) {
  const workdir = `/home/pyodide/work/${msg.entry}`;
  // data_as is the path the script reads, relative to its working directory; it may be
  // nested (data/raw/precomputed/p9/x.npz) but never absolute or above the workdir.
  const rel = String(msg.data_as);
  if (rel.startsWith("/") || rel.split("/").includes("..")) throw new Error(`bad data path ${rel}`);
  const dataPath = `${workdir}/${rel}`;
  pyodide.FS.mkdirTree(dataPath.slice(0, dataPath.lastIndexOf("/")));
  if (typeof msg.data_text === "string") {
    pyodide.FS.writeFile(dataPath, msg.data_text);
  } else {
    // Binary data (.npz): fetched once as bytes and written as is, so np.load reads the shipped file.
    const key = msg.data;
    if (!dataCache.has(key)) dataCache.set(key, await fetchOk(new URL(msg.data, base).href, "bytes"));
    pyodide.FS.writeFile(dataPath, dataCache.get(key));
  }
  const code = msg.code ?? (await fetchOk(new URL(msg.script, base).href));
  const formats = msg.formats || ["png"];
  const t0 = now();
  const runtime = pyodide.globals.get("runtime");
  const run = runtime.render;
  const fmts = pyodide.toPy(formats);
  let res;
  try {
    res = run.callKwargs(code, workdir, { name: `${msg.entry}-${msg.variant}.py`, formats: fmts, check: msg.check !== false });
  } finally {
    fmts.destroy();
    run.destroy();
    runtime.destroy();
  }
  const out = res.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
  res.destroy();
  const base_ = { type: "result", id: msg.id, entry: msg.entry, variant: msg.variant, stdout: out.stdout, total_ms: Math.round(now() - t0) };
  if (!out.ok) { post({ ...base_, ok: false, error: out.error }); return; }
  const files = out.files;
  const transfer = Object.values(files).map((f) => f.buffer);
  post({
    ...base_, ok: true, files, size_px: out.size_px, issues: out.issues, counts: out.counts, alt: out.alt,
    ms: out.ms, inspect_ms: out.inspect_ms, nfigs: out.nfigs,
  }, transfer);
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === "init") await init(msg);
    else if (msg.type === "render") await render(msg);
    else if (msg.type === "probe") {
      // Used by the browser gate only: proves the worker is bound by the page's CSP.
      try { await fetch(msg.url, { mode: "no-cors" }); post({ type: "probe", id: msg.id, blocked: false }); }
      catch { post({ type: "probe", id: msg.id, blocked: true }); }
    }
  } catch (err) {
    post({ type: "error", id: msg.id, stage: msg.type, message: String((err && err.message) || err) });
  }
};
