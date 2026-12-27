// Python worker: loads Pyodide from jsDelivr, unpacks the vendored seaborn bundle,
// and renders chart scripts with the shipped runtime.py + check_figure.py.
// Created from a blob: URL by app.js so it inherits the page's CSP; every relative
// path is therefore resolved against `base`, the page URL passed in "init".
//
// Atlas plates run in a mirror of the repo at REPO: the skill's fonts are written to
// REPO/skills/matplotlib/fonts at "init" (fetched while Pyodide loads), a plate's data
// files to REPO/<path> before each of its draws (fetched once, kept in dataCache; an
// edited main data file is written as its text instead), and the plate itself to
// REPO/<run_path> by runtime.render_plate. Messages:
//   init   { base, pyodide_cdn, seaborn, fonts: [{ url, repo_path }] }; while it runs the
//          worker posts { type: "progress", key, label, state } per stage and { type:
//          "bytes", bytes } (the sizes of the files it has fetched so far)
//   load   { packages }  loads Pyodide packages (scipy) once; replies { type: "loaded" }
//   render { entry, variant, code, ... }  a pattern: data_text or data, data_as
//          { kind: "plate", entry, code, run_path, files: [{ url, repo_path }], data_as,
//            data_text }  a plate
//          Every successful draw is kept in Python as "<entry>/<variant>" (the last one
//          per variant of one entry) for "proof".
//   proof  { key }  the skill's proof sheet of that kept figure, built by its own
//          scripts/proof.py (fetched once, on the first proof); replies { type:
//          "proof", ok, png, size_px, numbers, saved_mm, smallest_pt, ms } or
//          { ok: false, error }. Pillow, which proof.py needs, came with matplotlib.
// Renders and proofs run one after another (a proof waits for the draw before it).
//
// Lockdown (before anything else runs here, Pyodide included). The code this worker runs
// is the visitor's, and it may have come in a link; from Python, `import js` reaches this
// global and everything on it. A same-origin worker could write the origin's Cache
// Storage, which the service worker serves, and so plant a script on the page for every
// later visit. So the lock removes, from the global (GLOBAL) and from navigator (NAV),
// every name in Chromium's dedicated-worker scope (secure context, Chromium 160,
// enumerated in security.spec) that persists data or reaches another context:
//   storage    caches, CacheStorage, Cache; indexedDB and the IDB* interfaces;
//              navigator.storage, StorageManager (the origin's private file system),
//              navigator.storageBuckets, StorageBucket(Manager); the FileSystem* handles,
//              FileSystemObserver; webkitRequestFileSystem(Sync),
//              webkitResolveLocalFileSystem(Sync)URL;
//              cookieStore, CookieStore
//   contexts   BroadcastChannel; Worker and SharedWorker (a nested blob: worker starts
//              with pristine globals); navigator.locks, LockManager, Lock (shared with
//              every context of the origin); navigator.serviceWorker and the
//              registration's managers (ServiceWorker*, NavigationPreloadManager,
//              PushManager, PushSubscription*, SyncManager, PeriodicSyncManager,
//              BackgroundFetch*); Notification; IdleDetector
//   devices    navigator.usb, hid, serial and their interfaces
// Each name is redefined as a non-configurable undefined on the global (or navigator) and
// on every prototype in its chain that holds it, so neither Python nor JavaScript can
// define it back, and no getter is left to call on another object. importScripts takes
// only the pinned Pyodide folder named by "init" (parsed, so "../" cannot leave it). The
// lock is checked once made; if any name still resolves, "init" fails and Python never
// starts. What stays, and why (security.spec holds every other name of the scope to this
// list): the network (fetch, XMLHttpRequest, WebSocket(Stream), EventSource,
// WebTransport), bound by the CSP's connect-src, and the service worker stores only what
// it fetched and verified itself; postMessage to the page, whose handlers put text into
// the page as text only and take no ports (so MessageChannel reaches nothing); the
// language and data types, streams, encoders, crypto, timers, canvas, WebGL/WebGPU and
// codecs, which compute in this worker only; PERSISTENT and TEMPORARY, two
// non-configurable number constants (they cannot be redefined, and name nothing once the
// webkit file system is gone); read-only facts (navigator's userAgent,
// languages, connection, permissions.query, mediaCapabilities, gpu); close().
"use strict";

const LOCK = (() => {
  const nativeImport = self.importScripts.bind(self);
  let scripts = null; // the pinned Pyodide folder, set once by "init"
  const own = (o, n) => Object.prototype.hasOwnProperty.call(o, n);
  const seal = (o, n, value) => Object.defineProperty(o, n, { value, writable: false, configurable: false, enumerable: false });
  const chain = (o) => { const out = []; for (let x = o; x; x = Object.getPrototypeOf(x)) out.push(x); return out; };
  function deny(o, n) {
    for (const x of chain(o)) if (own(x, n)) seal(x, n, undefined);
    if (!own(o, n)) seal(o, n, undefined);
  }
  const GLOBAL = ["caches", "indexedDB", "BroadcastChannel", "Worker", "SharedWorker", "CacheStorage", "Cache",
    "IDBFactory", "IDBDatabase", "IDBObjectStore", "IDBTransaction", "IDBRequest", "IDBOpenDBRequest", "IDBIndex",
    "IDBCursor", "IDBCursorWithValue", "IDBKeyRange", "IDBRecord", "IDBVersionChangeEvent", "StorageManager",
    "StorageBucket", "StorageBucketManager", "FileSystemHandle", "FileSystemDirectoryHandle",
    "FileSystemFileHandle", "FileSystemSyncAccessHandle", "FileSystemWritableFileStream", "FileSystemObserver",
    "webkitRequestFileSystem", "webkitRequestFileSystemSync", "webkitResolveLocalFileSystemURL",
    "webkitResolveLocalFileSystemSyncURL", "ServiceWorkerContainer",
    "ServiceWorkerRegistration", "ServiceWorker", "NavigationPreloadManager", "PushManager", "PushSubscription",
    "PushSubscriptionOptions", "SyncManager", "PeriodicSyncManager", "BackgroundFetchManager",
    "BackgroundFetchRecord", "BackgroundFetchRegistration", "cookieStore", "CookieStore", "LockManager", "Lock",
    "Notification", "IdleDetector", "USB", "USBAlternateInterface", "USBConfiguration", "USBConnectionEvent",
    "USBDevice", "USBEndpoint", "USBInTransferResult", "USBInterface", "USBIsochronousInTransferPacket",
    "USBIsochronousInTransferResult", "USBIsochronousOutTransferPacket", "USBIsochronousOutTransferResult",
    "USBOutTransferResult", "HID", "HIDConnectionEvent", "HIDDevice", "HIDInputReportEvent", "Serial", "SerialPort"];
  const NAV = ["storage", "storageBuckets", "serviceWorker", "locks", "usb", "hid", "serial"];
  let ok = true;
  try {
    for (const n of GLOBAL) deny(self, n);
    for (const n of NAV) deny(self.navigator, n);
    function importScripts(...urls) {
      const hrefs = urls.map((u) => {
        const url = new URL(String(u), self.location.href);
        if (!scripts || url.origin !== scripts.origin || !url.pathname.startsWith(scripts.pathname)) {
          throw new TypeError("importScripts: only Pyodide's own folder");
        }
        return url.href;
      });
      return nativeImport(...hrefs);
    }
    for (const x of chain(self)) if (own(x, "importScripts")) seal(x, "importScripts", importScripts);
  } catch { ok = false; }
  const locked = () => ok
    && GLOBAL.every((n) => self[n] === undefined && globalThis[n] === undefined)
    && NAV.every((n) => self.navigator[n] === undefined)
    && typeof self.caches === "undefined" && typeof self.indexedDB === "undefined";
  return Object.freeze({
    check() { if (!locked()) throw new Error("the worker could not be locked down"); },
    allowScripts(base) {
      if (scripts) return; // once: a second "init" cannot widen it
      const u = new URL(String(base));
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("bad Pyodide folder");
      scripts = { origin: u.origin, pathname: u.pathname.endsWith("/") ? u.pathname : `${u.pathname}/` };
    },
  });
})();

const REPO = "/repo";
let pyodide = null;
let base = null;
const dataCache = new Map();
const loadedPackages = new Set();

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

// Write bytes at a path in Python's file system, making its folders.
function writeFile(path, data) {
  pyodide.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
  pyodide.FS.writeFile(path, data);
}
// A repo-relative path from the manifest: never absolute, never above the mirror.
function repoPath(rel) {
  rel = String(rel || "");
  if (!rel || rel.startsWith("/") || rel.split("/").includes("..")) throw new Error(`bad path ${rel}`);
  return `${REPO}/${rel}`;
}
async function cachedBytes(url) {
  if (!dataCache.has(url)) dataCache.set(url, fetchOk(new URL(url, base).href, "bytes"));
  try { return await dataCache.get(url); } catch (err) { dataCache.delete(url); throw err; }
}

async function init(msg) {
  if (base) throw new Error("init: already started");
  LOCK.check();
  base = msg.base;
  const cdn = msg.pyodide_cdn;
  LOCK.allowScripts(cdn);
  const t0 = now();
  // How much has come in: the sizes of the files this worker fetched (resource timing;
  // jsDelivr sends Timing-Allow-Origin, so its sizes are readable), posted every 400 ms
  // while init runs. Only finished fetches count, so the number never runs ahead.
  const fetched = () => {
    let b = 0;
    for (const e of performance.getEntriesByType("resource")) b += e.decodedBodySize || e.encodedBodySize || 0;
    return b;
  };
  const meter = setInterval(() => post({ type: "bytes", bytes: fetched() }), 400);
  try { await initStages(msg, cdn); } finally { clearInterval(meter); post({ type: "bytes", bytes: fetched() }); }
  const versions = pyodide.runPython("import json, runtime; json.dumps(runtime.versions())");
  post({ type: "ready", versions: JSON.parse(versions), pyodide: pyodide.version, ms: Math.round(now() - t0) });
}

async function initStages(msg, cdn) {
  // The fonts download while Pyodide loads; they are written once Python is up.
  const fonts = Promise.all((msg.fonts || []).map(async (f) => [f.repo_path, await cachedBytes(f.url)]));
  fonts.catch(() => {}); // awaited below; this only keeps an early failure from going unhandled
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
  await stage("fonts", "Fonts, font cache and seaborn import", async () => {
    for (const [path, bytes] of await fonts) writeFile(repoPath(path), bytes);
    pyodide.FS.mkdirTree(`${REPO}/figures`); // the repo has it; some plates save without mkdir
    await pyodide.runPythonAsync("runtime.warmup()");
  });
}

async function load(msg) {
  const want = (msg.packages || []).filter((p) => !loadedPackages.has(p));
  if (want.length) {
    await pyodide.loadPackage(want, { messageCallback: () => {} });
    for (const p of want) loadedPackages.add(p);
  }
  post({ type: "loaded", id: msg.id, packages: [...loadedPackages] });
}

async function renderPlate(msg) {
  // Every data file as shipped, then the edited main file's text over it.
  for (const f of msg.files || []) writeFile(repoPath(f.repo_path), await cachedBytes(f.url));
  if (typeof msg.data_text === "string" && msg.data_as) writeFile(repoPath(msg.data_as), msg.data_text);
  const t0 = now();
  const runtime = pyodide.globals.get("runtime");
  const run = runtime.render_plate;
  const fmts = pyodide.toPy(msg.formats || ["png"]);
  let res;
  try {
    res = run.callKwargs(msg.code, REPO, repoPath(msg.run_path).slice(REPO.length + 1),
      { formats: fmts, check: msg.check !== false, keep: `${msg.entry}/skill` });
  } finally {
    fmts.destroy();
    run.destroy();
    runtime.destroy();
  }
  return [res, t0];
}

async function render(msg) {
  if (msg.kind === "plate") return finish(msg, ...(await renderPlate(msg)));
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
    pyodide.FS.writeFile(dataPath, await cachedBytes(msg.data));
  }
  const code = msg.code ?? (await fetchOk(new URL(msg.script, base).href));
  const formats = msg.formats || ["png"];
  const t0 = now();
  const runtime = pyodide.globals.get("runtime");
  const run = runtime.render;
  const fmts = pyodide.toPy(formats);
  let res;
  try {
    res = run.callKwargs(code, workdir, { name: `${msg.entry}-${msg.variant}.py`, formats: fmts, check: msg.check !== false, keep: `${msg.entry}/${msg.variant}` });
  } finally {
    fmts.destroy();
    run.destroy();
    runtime.destroy();
  }
  return finish(msg, res, t0);
}

function finish(msg, res, t0) {
  const out = res.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
  res.destroy();
  const base_ = { type: "result", id: msg.id, entry: msg.entry, variant: msg.variant, stdout: out.stdout, total_ms: Math.round(now() - t0) };
  if (!out.ok) { post({ ...base_, ok: false, error: out.error }); return; }
  const files = out.files;
  const transfer = Object.values(files).map((f) => f.buffer);
  post({
    ...base_, ok: true, files, size_px: out.size_px, issues: out.issues, counts: out.counts, alt: out.alt,
    ms: out.ms, inspect_ms: out.inspect_ms, nfigs: out.nfigs, fonts: out.fonts,
  }, transfer);
}

let proofLoaded = null;
async function proof(msg) {
  if (!proofLoaded) {
    proofLoaded = fetchOk(new URL("py/proof.py", base).href)
      .then((text) => pyodide.FS.writeFile("/home/pyodide/demo/proof.py", text));
    proofLoaded.catch(() => { proofLoaded = null; });
  }
  await proofLoaded;
  const runtime = pyodide.globals.get("runtime");
  const make = runtime.proof_sheet;
  let out;
  try {
    const res = make(String(msg.key));
    out = res.toJs({ dict_converter: Object.fromEntries, create_proxies: false });
    res.destroy();
  } finally { make.destroy(); runtime.destroy(); }
  post({ type: "proof", id: msg.id, ...out }, out.png ? [out.png.buffer] : []);
}

// Draws and proofs queue: a proof reads the figure the draw before it kept.
let chain = Promise.resolve();
const queued = (fn) => (msg) => (chain = chain.then(() => fn(msg), () => fn(msg)));
const renderQ = queued(render), proofQ = queued(proof);

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === "init") await init(msg);
    else if (msg.type === "render") await renderQ(msg);
    else if (msg.type === "proof") await proofQ(msg);
    else if (msg.type === "load") await load(msg);
    else if (msg.type === "probe") {
      // Used by the browser gate only: proves the worker is bound by the page's CSP.
      try { await fetch(msg.url, { mode: "no-cors" }); post({ type: "probe", id: msg.id, blocked: false }); }
      catch { post({ type: "probe", id: msg.id, blocked: true }); }
    }
  } catch (err) {
    post({ type: "error", id: msg.id, stage: msg.type, message: String((err && err.message) || err) });
  }
};
