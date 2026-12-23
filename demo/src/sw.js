// Service worker for the playground (registered by share.js after Python first went
// live; the page works the same without it). Scope: this folder only.
//
//   sw.js?b=<build id>&py=<pyodide version>&cdn=<pyodide CDN base>&h=<trust digest>
//
// Two caches, both named with the prefix "mpl-demo-" (the page shares the blog's
// origin, so activate deletes only its own old caches):
//   mpl-demo-py-<pyodide version>   Pyodide's files from the pinned CDN folder. They
//                                   are immutable, so a new build of the page keeps them.
//   mpl-demo-page-<build id>        this build's own files.
//
// Trust. Anything on this origin that can write Cache Storage could plant a script
// here that this worker would then serve for every later visit (the Python worker could,
// until worker.js locked it down). So nothing is served from either cache unless its
// bytes hash to the sha256 this build expects, and nothing is stored that does not; a
// cached copy that does not match is evicted and the network answers instead. The
// expected hashes are the manifest's: `files` (every shipped file) and `pyodide_files`
// (Pyodide's core files, pinned in catalog.yaml), and the wheels' sha256 from
// pyodide-lock.json once that file has matched its pin. The manifest is itself trusted
// only when its bytes hash to `h`, the digest in this worker's own URL (the page reads it
// from <meta name="files-digest">), so all of it is vouched for: the hashes, the entries
// and their chips' code edits. The page carries `h`, so its own hash in the manifest is
// of the page with that meta's content emptied (build.py blank_page); a page is served
// only when it carries `h` and its blank form matches. The registered worker's URL is the
// one thing on the origin that a page script cannot rewrite, so a planted manifest.json
// (or page, or app.js) is never believed, online or offline. Without `h`, or with a manifest that does not match it (a newer build is
// live), the worker stores and serves nothing of its own: every request goes to the
// network. Own requests with a query string, or for a path the manifest does not list,
// go to the network and are not stored.
//
// Strategies:
//   Pyodide CDN files   verified cache first. Always fetched as CORS without credentials
//                       (jsDelivr sends Access-Control-Allow-Origin: *), so the cache
//                       never holds an opaque response; a CORS response also answers
//                       importScripts' no-cors request for pyodide.js. A file that is
//                       neither pinned nor in the lock goes to the network, unstored.
//   navigations         network first (stored when it is this build's verified page),
//                       then the cached page if it still matches (offline).
//   manifest.json       network first, stored only when it matches `h`.
//   other own files     verified cache first, unless the page just loaded from the
//                       network belongs to another build (then the network only, until
//                       the page registers that build's worker).
// Install precaches the page's files (manifest "files", minus LAZY: the pre-rendered
// charts and the atlas plates' pictures, cached as they are shown, and the plates' data
// under data/raw/, cached when a plate first draws; the skill's fonts under fonts/skill/
// are precached, since every plate needs them) and Pyodide's: the core files and the wheels of
// PACKAGES with their dependencies, read from pyodide-lock.json (Pillow among them: it is
// a dependency of matplotlib, and the proof control's py/proof.py, precached with the
// page's files, needs nothing else). The Pyodide files are
// immutable (max-age one year), so right after the first live start they mostly come
// from the HTTP cache; the page's own files are revalidated (cache: "no-cache"), so a
// stale HTTP copy of an older build is never stored under this build's name.
// Requests from the Python worker (a blob: worker) go through this worker too: Chromium
// gives a blob: worker its creator's service worker. Not the first Python worker of a
// first visit, though: it starts before this worker is registered, and claim() does not
// reach it. So the page also posts { type: "keep", urls, packages } (share.js) for what
// its draws used: a plate's data files and picture, and the Pyodide packages it loaded
// (scipy). This worker caches those it lacks: own files only when the manifest lists them
// under LAZY, packages with their dependencies from the verified pyodide-lock.json. A
// plate drawn on a first visit then draws offline as well.
"use strict";

const PREFIX = "mpl-demo-";
const params = new URL(self.location.href).searchParams;
const BUILD = params.get("b") || "dev";
const PY = params.get("py") || "0";
const CDN = params.get("cdn") || "";
const DIGEST = params.get("h") || "";
const SCOPE = new URL("./", self.location.href).href;
const SCOPE_PATH = new URL(SCOPE).pathname;
const PY_CACHE = `${PREFIX}py-${PY}`;
const PAGE_CACHE = `${PREFIX}page-${BUILD}`;
const PACKAGES = ["matplotlib", "pandas"]; // as worker.js loads them at start; scipy is
// loaded on demand and cached the first time a plate asks for it
const LAZY = ["img/prerender/", "img/og.png", "data/raw/"]; // own files not precached
const CORE = ["pyodide.js", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
const stats = { hit: 0, net: 0, fail: 0, evicted: 0, refused: 0 };
let navBuild = null; // build id of the last page this worker fetched from the network

const isCdn = (url) => CDN && url.startsWith(CDN);
const isOwn = (url) => url.startsWith(SCOPE);
const cdnRequest = (url) => new Request(url, { mode: "cors", credentials: "omit" });
const ownRequest = (req) => new Request(req, { cache: "no-cache" });
const enc = new TextEncoder();
const dec = new TextDecoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (buf) => hex(await crypto.subtle.digest("SHA-256", buf));

// ---------------------------------------------------------------- trust
// A manifest response's parsed body when its bytes hash to `h`, else null.
async function believe(res) {
  if (!DIGEST || !res || !res.ok) return null;
  try {
    const buf = await res.clone().arrayBuffer();
    if ((await sha(buf)) !== DIGEST) return null;
    const m = JSON.parse(dec.decode(buf));
    return m.build_id === BUILD ? m : null;
  } catch { return null; }
}
// The hash a page is held to: of its text with the files-digest meta emptied, when it
// carries this worker's digest exactly once; else null (never matches).
const META = (d) => `<meta name="files-digest" content="${d}">`;
async function pageHash(buf) {
  const text = dec.decode(buf);
  const at = text.indexOf(META(DIGEST));
  if (!DIGEST || at < 0 || text.indexOf(META(DIGEST), at + 1) >= 0) return null;
  return sha(enc.encode(text.slice(0, at) + META("") + text.slice(at + META(DIGEST).length)));
}
let trust = null; // Promise of { files: Map, cdn: Map, lock } or null; again after a null
function trusted() {
  if (!trust) trust = loadTrust().catch(() => null).then((t) => { if (!t) trust = null; return t; });
  return trust;
}
async function loadTrust() {
  if (!DIGEST) return null;
  const key = SCOPE + "manifest.json";
  const cache = await caches.open(PAGE_CACHE);
  let m = null;
  try {
    const net = await fetch(new Request(key, { cache: "no-cache" }));
    m = await believe(net);
    if (m) await cache.put(key, net);
  } catch { /* offline: the cached copy, if it still matches */ }
  if (!m) {
    const hit = await cache.match(key);
    m = await believe(hit);
    if (hit && !m) { stats.evicted++; await cache.delete(key); }
  }
  if (!m) return null;
  return { files: new Map(Object.entries(m.files || {})), cdn: new Map(Object.entries(m.pyodide_files || {})), lock: null };
}
// pyodide-lock.json, once it matched its pin: { hashes: file name -> sha256, packages }.
async function lockOf(t) {
  if (!t.lock) {
    t.lock = (async () => {
      const want = t.cdn.get("pyodide-lock.json");
      if (!want) return null;
      const res = await verified(PY_CACHE, CDN + "pyodide-lock.json", want, cdnRequest(CDN + "pyodide-lock.json"));
      const buf = await res.arrayBuffer();
      if (!res.ok || (await sha(buf)) !== want) return null;
      const packages = JSON.parse(dec.decode(buf)).packages || {};
      return { packages, hashes: new Map(Object.values(packages).map((p) => [p.file_name, p.sha256])) };
    })().catch(() => null).then((l) => { if (!l) t.lock = null; return l; });
  }
  return t.lock;
}
async function cdnHash(t, file) {
  if (!t || !file) return null;
  if (t.cdn.has(file)) return t.cdn.get(file);
  const lock = await lockOf(t);
  return (lock && lock.hashes.get(file)) || null;
}
// The path of an own file under the scope, or null when it has a query string.
function ownPath(url) {
  const u = new URL(url);
  if (u.search) return null;
  return u.pathname.slice(SCOPE_PATH.length);
}

// A cached response whose bytes hash to `want`, else the network's (stored when it does).
async function verified(cacheName, key, want, netRequest, hashOf = sha) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(key);
  if (hit) {
    if ((await hashOf(await hit.clone().arrayBuffer())) === want) { stats.hit++; return hit; }
    stats.evicted++;
    await cache.delete(key);
  }
  stats.net++;
  let res;
  try { res = await fetch(netRequest); } catch (err) { stats.fail++; throw err; }
  if (res.ok && (res.type === "cors" || res.type === "basic")) {
    if ((await hashOf(await res.clone().arrayBuffer())) === want) await cache.put(key, res.clone());
    else stats.refused++;
  }
  return res;
}
const network = (req) => { stats.net++; return fetch(req); };

// ---------------------------------------------------------------- install
async function precache() {
  const t = await trusted();
  if (!t) return;
  const tasks = [];
  if (CDN) {
    const files = new Set(CORE);
    const lock = await lockOf(t);
    if (lock) {
      const seen = new Set();
      const walk = (name) => {
        const p = lock.packages[name];
        if (!p || seen.has(name)) return;
        seen.add(name);
        files.add(p.file_name);
        (p.depends || []).forEach(walk);
      };
      PACKAGES.forEach(walk);
    }
    for (const f of files) {
      tasks.push(cdnHash(t, f).then((want) => want && verified(PY_CACHE, CDN + f, want, cdnRequest(CDN + f))));
    }
  }
  for (const [f, want] of t.files) {
    if (LAZY.some((p) => f.startsWith(p))) continue;
    const key = f === "index.html" ? SCOPE : SCOPE + f;
    tasks.push(verified(PAGE_CACHE, key, want, new Request(key, { cache: "no-cache" }), f === "index.html" ? pageHash : sha));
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

// ---------------------------------------------------------------- fetch
async function cdnFile(req) {
  const url = req.url.split("#")[0];
  const file = new URL(url).search ? null : url.slice(CDN.length);
  const want = await cdnHash(await trusted(), file);
  if (!want) return network(cdnRequest(url));
  return verified(PY_CACHE, url, want, cdnRequest(url));
}

async function ownFile(req) {
  if (navBuild && navBuild !== BUILD) return network(ownRequest(req)); // another build's page: revalidated
  const path = ownPath(req.url);
  const t = path ? await trusted() : null;
  const want = t && t.files.get(path);
  if (!want || path === "index.html") return network(req);
  return verified(PAGE_CACHE, SCOPE + path, want, ownRequest(req));
}

async function manifestFile(req) {
  const key = SCOPE + "manifest.json";
  try {
    stats.net++;
    const res = await fetch(ownRequest(req));
    if (await believe(res)) await (await caches.open(PAGE_CACHE)).put(key, res.clone());
    return res;
  } catch (err) {
    const cache = await caches.open(PAGE_CACHE);
    const hit = await cache.match(key);
    if (await believe(hit)) { stats.hit++; return hit; }
    if (hit) { stats.evicted++; await cache.delete(key); }
    stats.fail++;
    throw err;
  }
}

async function navigate(request) {
  const key = SCOPE; // the page, whatever its hash or query
  const cache = await caches.open(PAGE_CACHE);
  try {
    stats.net++;
    const res = await fetch(request);
    if (res.ok && res.type === "basic") {
      const buf = await res.clone().arrayBuffer();
      const m = dec.decode(buf).match(/<meta name="build-id" content="([^"]+)">/);
      navBuild = m ? m[1] : null;
      if (navBuild === BUILD) {
        const t = await trusted();
        if (t && (await pageHash(buf)) === t.files.get("index.html")) await cache.put(key, res.clone());
      }
    }
    return res;
  } catch (err) {
    const t = await trusted();
    const want = t && t.files.get("index.html");
    const hit = await cache.match(key);
    if (hit && want && (await pageHash(await hit.clone().arrayBuffer())) === want) { stats.hit++; return hit; }
    if (hit) { stats.evicted++; await cache.delete(key); }
    stats.fail++;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = req.url;
  if (isCdn(url)) {
    event.respondWith(cdnFile(req));
  } else if (isOwn(url)) {
    const path = url.slice(SCOPE.length).split("#")[0];
    if (req.mode === "navigate") event.respondWith(navigate(req));
    else if (path === "manifest.json") event.respondWith(manifestFile(req));
    else event.respondWith(ownFile(req));
  }
});

// ---------------------------------------------------------------- keep
// Only what the manifest lists: own files under LAZY, and packages of the verified lock.
async function keep(urls, packages) {
  const t = await trusted();
  if (!t) return;
  const tasks = [];
  for (const u of urls) {
    let url;
    try { url = new URL(String(u), SCOPE).href; } catch { continue; }
    const path = isOwn(url) ? ownPath(url) : null;
    const want = path && LAZY.some((p) => path.startsWith(p)) && t.files.get(path);
    if (want) tasks.push(verified(PAGE_CACHE, SCOPE + path, want, ownRequest(new Request(SCOPE + path))));
  }
  const lock = CDN && packages.length ? await lockOf(t) : null;
  if (lock) {
    const files = new Set();
    const walk = (name) => {
      const p = Object.prototype.hasOwnProperty.call(lock.packages, name) ? lock.packages[name] : null;
      if (!p || files.has(p.file_name)) return;
      files.add(p.file_name);
      (p.depends || []).forEach(walk);
    };
    packages.forEach((n) => walk(String(n)));
    for (const f of files) {
      const want = lock.hashes.get(f);
      if (want) tasks.push(verified(PY_CACHE, CDN + f, want, cdnRequest(CDN + f)));
    }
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
  event.source.postMessage({ type: "sw-stats", build: BUILD, py: PY, trusted: !!trust, ...stats, ...wire });
});
