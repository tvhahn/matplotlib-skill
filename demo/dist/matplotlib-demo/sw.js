// Service worker for the playground (registered by share.js after Python first went
// live; the page works the same without it). Scope: this folder only.
//
//   sw.js?b=<build id>&py=<pyodide version>&cdn=<pyodide CDN base>
//
// Two caches, both named with the prefix "mpl-demo-" (the page shares the blog's
// origin, so activate deletes only its own old caches):
//   mpl-demo-py-<pyodide version>   Pyodide's files from the pinned CDN folder. They
//                                   are immutable, so a new build of the page keeps them.
//   mpl-demo-page-<build id>        this build's own files.
// Strategies:
//   Pyodide CDN files   cache first. Always fetched as CORS without credentials
//                       (jsDelivr sends Access-Control-Allow-Origin: *), so the cache
//                       never holds an opaque response; a CORS response also answers
//                       importScripts' no-cors request for pyodide.js.
//   navigations         network first, then the cached page (offline).
//   manifest.json       network first, so a new build shows up.
//   other own files     cache first, unless the page just loaded from the network
//                       belongs to another build (then network first until the page
//                       registers that build's worker).
// Install precaches the page's files (manifest "files", minus LAZY: the pre-rendered
// charts and the atlas plates' pictures, cached as they are shown, and the plates' data
// under data/raw/, cached when a plate first draws; the skill's fonts under fonts/skill/
// are precached, since every plate needs them) and Pyodide's: the core files and the wheels of
// PACKAGES with their dependencies, read from pyodide-lock.json (Pillow among them: it is
// a dependency of matplotlib, and the proof control's py/proof.py, precached with the
// page's files, needs nothing else). The Pyodide files are
// immutable (max-age one year), so right after the first live start they mostly come
// from the HTTP cache (measured in a Playwright context: 17 of 18 files; the 6.9 MB
// matplotlib wheel was fetched again); the page's own files are revalidated (cache: "no-cache"), so a stale HTTP
// copy of an older build is never stored under this build's name.
// Requests from the Python worker (a blob: worker) go through this worker too: Chromium
// gives a blob: worker its creator's service worker. Not the first Python worker of a
// first visit, though: it starts before this worker is registered, and claim() does not
// reach it. So the page also posts { type: "keep", urls, packages } (share.js) for what
// its draws used: a plate's data files and picture, and the Pyodide packages it loaded
// (scipy). This worker caches those it lacks: own files under LAZY only, packages with
// their dependencies from pyodide-lock.json. A plate drawn on a first visit then draws
// offline as well.
"use strict";

const PREFIX = "mpl-demo-";
const params = new URL(self.location.href).searchParams;
const BUILD = params.get("b") || "dev";
const PY = params.get("py") || "0";
const CDN = params.get("cdn") || "";
const SCOPE = new URL("./", self.location.href).href;
const PY_CACHE = `${PREFIX}py-${PY}`;
const PAGE_CACHE = `${PREFIX}page-${BUILD}`;
const PACKAGES = ["matplotlib", "pandas"]; // as worker.js loads them at start; scipy is
// loaded on demand and cached (cache first) the first time a plate asks for it
const LAZY = ["img/prerender/", "img/og.png", "data/raw/"]; // own files not precached
const CORE = ["pyodide.js", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
const stats = { hit: 0, net: 0, fail: 0 };
let navBuild = null; // build id of the last page this worker fetched from the network

const isCdn = (url) => CDN && url.startsWith(CDN);
const isOwn = (url) => url.startsWith(SCOPE);
const cdnRequest = (url) => new Request(url, { mode: "cors", credentials: "omit" });
const ownRequest = (req) => new Request(req, { cache: "no-cache" });

// Fetch and keep a good response (CORS or same-origin; never opaque, never an error).
async function fetchAndPut(cacheName, request, key) {
  const res = await fetch(request);
  if (res.ok && (res.type === "cors" || res.type === "basic")) {
    const cache = await caches.open(cacheName);
    await cache.put(key || request, res.clone());
  }
  return res;
}

async function precache() {
  const tasks = [];
  if (CDN) {
    const lockRes = await fetchAndPut(PY_CACHE, cdnRequest(CDN + "pyodide-lock.json"));
    const files = new Set(CORE);
    if (lockRes.ok) {
      const pkgs = (await lockRes.json()).packages || {};
      const seen = new Set();
      const walk = (name) => {
        const p = pkgs[name];
        if (!p || seen.has(name)) return;
        seen.add(name);
        files.add(p.file_name);
        (p.depends || []).forEach(walk);
      };
      PACKAGES.forEach(walk);
    }
    const have = await caches.open(PY_CACHE);
    for (const f of files) {
      tasks.push(have.match(CDN + f).then((hit) => hit || fetchAndPut(PY_CACHE, cdnRequest(CDN + f))));
    }
  }
  const man = await fetchAndPut(PAGE_CACHE, new Request(SCOPE + "manifest.json", { cache: "no-cache" }));
  if (man.ok) {
    const m = await man.clone().json();
    if (m.build_id === BUILD) {
      const own = ["", ...Object.keys(m.files || {}).filter((f) => !LAZY.some((p) => f.startsWith(p)))];
      for (const f of own) tasks.push(fetchAndPut(PAGE_CACHE, new Request(SCOPE + f, { cache: "no-cache" })));
    }
  }
  // Best effort: a file that fails now is cached the first time it is used.
  await Promise.allSettled(tasks);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = new Set([PY_CACHE, PAGE_CACHE]);
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && !keep.has(name)) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

async function cacheFirst(cacheName, request, netRequest) {
  const hit = await caches.match(request, { cacheName, ignoreSearch: false });
  if (hit) { stats.hit++; return hit; }
  stats.net++;
  try { return await fetchAndPut(cacheName, netRequest || request, request.url); } catch (err) { stats.fail++; throw err; }
}

async function networkFirst(cacheName, request, key) {
  try {
    stats.net++;
    return await fetchAndPut(cacheName, request, key);
  } catch (err) {
    const hit = await caches.match(key || request, { cacheName });
    if (hit) { stats.hit++; return hit; }
    stats.fail++;
    throw err;
  }
}

async function navigate(request) {
  const key = SCOPE; // the page, whatever its hash or query
  try {
    stats.net++;
    const res = await fetch(request);
    if (res.ok && res.type === "basic") {
      const text = await res.clone().text();
      const m = text.match(/<meta name="build-id" content="([^"]+)">/);
      navBuild = m ? m[1] : null;
      if (navBuild === BUILD) await (await caches.open(PAGE_CACHE)).put(key, res.clone());
    }
    return res;
  } catch (err) {
    const hit = await caches.match(key, { cacheName: PAGE_CACHE });
    if (hit) { stats.hit++; return hit; }
    stats.fail++;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = req.url;
  if (isCdn(url)) {
    event.respondWith(cacheFirst(PY_CACHE, req, cdnRequest(url)));
  } else if (isOwn(url)) {
    const path = url.slice(SCOPE.length).split("#")[0];
    if (req.mode === "navigate") event.respondWith(navigate(req));
    else if (path === "manifest.json") event.respondWith(networkFirst(PAGE_CACHE, req));
    else if (navBuild && navBuild !== BUILD) event.respondWith(networkFirst(PAGE_CACHE, ownRequest(req), req.url));
    else event.respondWith(cacheFirst(PAGE_CACHE, req, ownRequest(req)));
  }
});

async function keep(urls, packages) {
  const have = await caches.open(PAGE_CACHE);
  const tasks = [];
  for (const u of urls) {
    const url = new URL(String(u), SCOPE).href;
    if (!isOwn(url) || !LAZY.some((p) => url.slice(SCOPE.length).startsWith(p))) continue;
    tasks.push(have.match(url).then((hit) => hit || fetchAndPut(PAGE_CACHE, ownRequest(new Request(url)), url)));
  }
  if (CDN && packages.length) {
    const lock = await caches.match(CDN + "pyodide-lock.json", { cacheName: PY_CACHE });
    const pkgs = lock ? (await lock.json()).packages || {} : {};
    const files = new Set();
    const walk = (name) => {
      const p = pkgs[name];
      if (!p || files.has(p.file_name)) return;
      files.add(p.file_name);
      (p.depends || []).forEach(walk);
    };
    packages.forEach((n) => walk(String(n)));
    const py = await caches.open(PY_CACHE);
    for (const f of files) tasks.push(py.match(CDN + f).then((hit) => hit || fetchAndPut(PY_CACHE, cdnRequest(CDN + f))));
  }
  await Promise.allSettled(tasks);
}

// share.js asks for these numbers in tests ("stats") and posts "keep" (above); nothing
// else is accepted.
self.addEventListener("message", (event) => {
  const d = event.data;
  if (d && d.type === "keep" && Array.isArray(d.urls)) {
    event.waitUntil(keep(d.urls.slice(0, 200), Array.isArray(d.packages) ? d.packages.slice(0, 8) : []).catch(() => {}));
    return;
  }
  if (event.data !== "stats" || !event.source) return;
  // What this worker's own fetches cost on the wire (jsDelivr sends Timing-Allow-Origin).
  const res = performance.getEntriesByType("resource").filter((e) => isCdn(e.name));
  const wire = { cdn_fetches: res.length, cdn_bytes_on_wire: res.reduce((n, e) => n + e.transferSize, 0),
    cdn_bytes: res.reduce((n, e) => n + e.decodedBodySize, 0) };
  event.source.postMessage({ type: "sw-stats", build: BUILD, py: PY, ...stats, ...wire });
});
