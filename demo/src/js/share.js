// Share and keep, and feel instant (plan moves 4 and 5). Everything here goes through
// window.Playground (app.js); it adds DOM of its own and edits no other file's markup.
//
//   link      a "link" button beside the downloads copies a URL whose hash holds the
//             open chart and whatever of its code (and, when small, its data) differs
//             from the shipped text:
//               #mpl=1.<base64url of deflate-raw(JSON)>   (0.<base64url of JSON> where
//                                                         CompressionStream is missing)
//               JSON { v: 1, e: entry id, s?: skill.py, b?: plain.py, d?: data text }
//             The URL is held under MAX_URL characters: the data goes first, then the
//             button says "too long". With your own CSV in use (html[data-owndata]) the
//             data rides along when it fits (a hash never reaches a server); the button's
//             name says so, and so does its confirmation ("copied, with your data", or
//             "copied, code only" when the file is too big for a link). Opening such a URL (or pasting one into the address
//             bar) restores the chart and the texts once Playground.ready() has the
//             manifest, without starting Python: the pre-render stays until Run or an
//             edit, the edited dot gets a lamp ring and Run a lamp border. The hash is
//             untrusted: it is size-capped before and after inflating, the entry id must
//             be a playable entry of the manifest, and the texts only ever become editor
//             text (Playground.setText), never markup. The hash is then removed from the
//             address bar, so a reload keeps later edits (below).
//   keep      edited texts per chart live in sessionStorage ("mpl-demo:edits:<id>", only
//             the files that differ from the shipped text) and the open chart in
//             "mpl-demo:open"; a reload restores both, all of a chart's files or none
//             (a chart whose write failed, sessionStorage being full, keeps nothing,
//             so its code never comes back without its data). Reset forgets them.
//             A plain visit with nothing kept fetches nothing.
//   intent    on desktop (Playground.eager(), app.js's first-edit rule: not phones or
//             tablets, Save-Data or reduced-data), the pointer resting on the code or focus landing in it
//             starts Python (Playground.ensureLive("intent")), so the first edit usually
//             finds it up. Looking at the chart and flipping the switch download nothing.
//   loader    the Run button is the progress indicator: a lamp bar along its bottom edge
//             follows the "progress" events and its label counts the seconds ("▶ 7 s").
//             The floating #loader card is hidden by share.css.
//   offline   after Python first goes live (or at once when a service worker already
//             controls the page), sw.js is registered; see its header.
//   strip     the chart strip is a toolbar: one tab stop, arrow keys, Home and End move
//             along it and open the chart they land on; the open chart's thumbnail is
//             scrolled into the strip's view.
"use strict";

(() => {
  const P = window.Playground;
  if (!P) return;
  const $ = (id) => document.getElementById(id);
  const config = JSON.parse($("config").textContent);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const FILES = ["skill", "before", "data"];
  const KEYS = { skill: "s", before: "b", data: "d" };
  const HASH = "#mpl=";
  const MAX_URL = 8000;          // characters, whole URL
  const MAX_HASH = 24000;        // characters of a hash we try to read
  const MAX_JSON = 1 << 20;      // bytes after inflating
  const MAX_TEXT = 400000;       // characters per file, in a link
  const MAX_KEEP = 2300000;      // characters per file, kept for a reload (your CSV is up to 2 MB)

  // ---------------------------------------------------------------- shipped texts
  const hasBefore = (rec) => !!(rec && rec.variants && rec.variants.before);
  const isNpz = (rec) => !!rec && (rec.data_kind === "npz" || /\.npz$/i.test(rec.data_as || ""));
  const originalsNow = new Map(); // shipped texts once loaded (for the synchronous pagehide write)
  async function originals(rec) {
    const o = await P.originals(rec.id);
    if (!o) throw new Error(`${rec.id}: no shipped texts`);
    originalsNow.set(rec.id, o);
    return o;
  }
  const playableRec = (id) => {
    const m = P.manifest();
    return (m && typeof id === "string" && m.entries.find((e) => e.id === id && e.playground !== false)) || null;
  };
  // Lines (1-based) of `after` that differ from `before`: what lies between the common
  // first and last lines, so one inserted line marks one line, not the rest of the file.
  function changedLines(before, after) {
    const a = String(before ?? "").split("\n"), b = String(after).split("\n");
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    let j = 0;
    while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    const out = [];
    for (let k = i; k < b.length - j; k++) out.push(k + 1);
    return out;
  }
  // A plate's data is text only when its tab is editable (data_tab "edit").
  const dataText = (rec) => (rec && rec.kind === "plate" ? rec.data_tab === "edit" : !isNpz(rec));
  const fileApplies = (rec, f) => (f === "before" ? hasBefore(rec) : f === "data" ? dataText(rec) : true);

  // ---------------------------------------------------------------- session keep
  const store = {
    get(k) { try { return JSON.parse(sessionStorage.getItem(`mpl-demo:${k}`)); } catch { return null; } },
    set(k, v) {
      try { sessionStorage.setItem(`mpl-demo:${k}`, JSON.stringify(v)); return true; } catch { /* full or off */ }
      try { sessionStorage.removeItem(`mpl-demo:${k}`); } catch { /* off */ } // nothing stale stays
      return false;
    },
    del(k) { try { sessionStorage.removeItem(`mpl-demo:${k}`); } catch { /* off */ } },
    any() { try { return Object.keys(sessionStorage).some((k) => k.startsWith("mpl-demo:")); } catch { return false; } },
  };
  const pending = new Map(); // entry id -> { file: text } not yet written
  let flushTimer = null;
  function queueSave(entry, file, value) {
    if (!pending.has(entry)) pending.set(entry, {});
    pending.get(entry)[file] = value;
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, 400);
  }
  // Keep the files of an entry that differ from the shipped text (all of them when the
  // shipped text is not loaded yet; a later write trims them).
  function write(entry, files, rec, orig) {
    const kept = Object.assign({}, (store.get(`edits:${entry}`) || {}).files, files);
    const changed = {};
    for (const f of FILES) {
      if (typeof kept[f] === "string" && (!rec || fileApplies(rec, f)) && (!orig || kept[f] !== orig[f])) changed[f] = kept[f];
    }
    // held: the files whose kept text is not cleared (app.js put: a link's text not run
    // yet): a reload brings those back held, as the link opened them; the others come back
    // as the visitor's.
    const held = Object.keys(changed).filter((f) => !P.cleared(f, changed[f]));
    if (Object.keys(changed).length) store.set(`edits:${entry}`, { v: 2, files: changed, ...(held.length ? { held } : {}) });
    else store.del(`edits:${entry}`);
  }
  async function flush() {
    flushTimer = null;
    const work = [...pending.entries()];
    pending.clear();
    if (!work.length || !(await P.ready())) return;
    for (const [entry, files] of work) {
      const rec = playableRec(entry);
      if (!rec) continue;
      let orig;
      try { orig = await originals(rec); } catch { continue; }
      write(entry, files, rec, orig);
    }
  }
  // The page is going away (a reload inside the debounce): write now, synchronously.
  window.addEventListener("pagehide", () => {
    clearTimeout(flushTimer);
    for (const [entry, files] of pending) write(entry, files, playableRec(entry), originalsNow.get(entry));
    pending.clear();
  });

  const restored = new Set();   // entries whose kept edits were applied this page load
  let linkTarget = null;        // an entry a link is opening: its kept edits are not applied
  P.on("text", ({ entry, file, value, source }) => {
    if (source === "session") return;
    // The address bar's link (no clipboard) is out of date once the code changes again.
    if (source !== "link" && location.hash.startsWith(HASH) && store.get("own-hash") === location.hash) { dropHash(); store.del("own-hash"); }
    if (source === "reset") {
      if (pending.has(entry)) delete pending.get(entry)[file];
      store.del(`edits:${entry}`);
      store.del(`prior:${entry}`);
      if (entry === P.entry().id) priorBtn.hidden = true;
      if (linked === entry) showLinked(null);
      return;
    }
    if (typeof value === "string") queueSave(entry, file, value);
  });
  // Which kept files are not cleared: "held" lists them ("link: true", from an older
  // build, holds them all).
  const heldIn = (rec) => (f) => !!rec && (rec.link === true || (Array.isArray(rec.held) && rec.held.includes(f)));
  // Run pressed on a link's code: the kept copy is the visitor's now.
  P.on("trust", ({ entry }) => {
    const kept = store.get(`edits:${entry}`);
    if (!kept || !kept.files || !(kept.link || kept.held)) return;
    const held = Object.keys(kept.files).filter((f) => !P.cleared(f, kept.files[f]));
    delete kept.link;
    if (held.length) kept.held = held; else delete kept.held;
    store.set(`edits:${entry}`, kept);
  });
  P.on("entry", ({ id, rec }) => {
    if (id === config.hero) store.del("open"); else store.set("open", id);
    strip.sync(true);
    if (linked && linked !== id) showLinked(null);
    showPrior();
    if (restored.has(id) || linkTarget === id) return;
    restored.add(id);
    const kept = store.get(`edits:${id}`);
    if (!kept || !kept.files) return;
    const files = FILES.filter((f) => kept.files[f] !== undefined && fileApplies(rec, f));
    // All or nothing: code written for a file never comes back without that file.
    if (files.some((f) => typeof kept.files[f] !== "string" || kept.files[f].length > MAX_KEEP)) { store.del(`edits:${id}`); return; }
    // A file still holding a link's text, never run, comes back held as it was.
    const isHeld = heldIn(kept);
    for (const f of files) {
      const v = kept.files[f];
      const now = P.text(f);
      // A plate's data text may not be loaded yet (null): the kept text is set all the same.
      if (now !== v) P.setText(f, v, { mark: now == null ? [] : changedLines(now, v), source: "session", origin: isHeld(f) ? "none" : "visitor" });
    }
  });

  // ---------------------------------------------------------------- link: encoding
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  function b64url(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64url(str) {
    const s = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  // Pipe bytes through a (de)compression stream, stopping past `cap` output bytes.
  async function through(bytes, stream, cap) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > cap) { reader.cancel().catch(() => {}); throw new Error("too large"); }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  async function encodeState(state) {
    const raw = enc.encode(JSON.stringify(state));
    let best = `0.${b64url(raw)}`;
    try {
      const z = `1.${b64url(await through(raw, new CompressionStream("deflate-raw"), Infinity))}`;
      if (z.length < best.length) best = z;
    } catch { /* no CompressionStream: plain base64url */ }
    return best;
  }
  async function decodeHash(hash) {
    if (!hash.startsWith(HASH) || hash.length > MAX_HASH) return null;
    const m = /^([01])\.([A-Za-z0-9_-]+)$/.exec(hash.slice(HASH.length));
    if (!m) return null;
    try {
      let bytes = unb64url(m[2]);
      if (m[1] === "1") bytes = await through(bytes, new DecompressionStream("deflate-raw"), MAX_JSON);
      else if (bytes.length > MAX_JSON) return null;
      const st = JSON.parse(dec.decode(bytes));
      if (!st || typeof st !== "object" || st.v !== 1 || typeof st.e !== "string" || !/^[\w.-]{1,80}$/.test(st.e)) return null;
      const files = {};
      for (const f of FILES) {
        const v = st[KEYS[f]];
        if (v === undefined) continue;
        if (typeof v !== "string" || v.length > MAX_TEXT) return null;
        files[f] = v;
      }
      return { e: st.e, files };
    } catch { return null; }
  }
  const pageUrl = () => location.href.split("#")[0];
  const dropHash = () => { if (location.hash) history.replaceState(history.state, "", pageUrl()); };

  // ---------------------------------------------------------------- link: open
  let linked = null; // entry id opened from a link and not reset or left since
  const dirty = $("dirty");
  const dirtyText = dirty.querySelector(".visually-hidden");
  const run = $("run");
  function showLinked(id) {
    linked = id;
    dirty.classList.toggle("linked", !!id);
    dirty.title = id ? "Edited: opened from a link" : "Edited";
    if (dirtyText) dirtyText.textContent = id ? "edited, opened from a link" : "edited";
    run.classList.toggle("nudge", !!id && (!P.isLive() || P.held(id)));
  }
  // A link opened over edits of the same chart keeps them recoverable: they move to
  // "mpl-demo:prior:<id>" (with "held": the files whose text was not cleared) and a button
  // in the run line ("your edits") brings the whole bench back as it was: every file, the
  // ones the visitor had not changed as shipped, so nothing of the link stays behind;
  // a file that held a link's code never run comes back held.
  const priorBtn = document.createElement("button");
  priorBtn.type = "button";
  priorBtn.className = "link-prior";
  priorBtn.textContent = "your edits";
  priorBtn.title = "Bring back your edits of this chart, from before the link";
  priorBtn.hidden = true;
  $("run-state").after(priorBtn);
  const showPrior = () => { const id = P.entry().id; priorBtn.hidden = !store.get(`prior:${id}`); };
  priorBtn.addEventListener("click", async () => {
    const id = P.entry().id;
    const prior = store.get(`prior:${id}`);
    const rec = playableRec(id);
    if (!prior || !prior.files || !rec) return;
    let orig;
    try { orig = await originals(rec); } catch { return; }
    if (P.entry().id !== id) return;
    store.del(`prior:${id}`);
    priorBtn.hidden = true;
    const isHeld = heldIn(prior);
    for (const f of FILES) {
      if (!fileApplies(rec, f)) continue;
      const mine = typeof prior.files[f] === "string";
      const v = mine ? prior.files[f] : orig[f];
      if (typeof v !== "string") continue;
      if (P.text(f) !== v) P.setText(f, v, { mark: changedLines(P.text(f), v), source: "prior", origin: !mine ? "shipped" : isHeld(f) ? "none" : "visitor" });
    }
    showLinked(null);
    document.documentElement.dataset.link = "prior";
  });

  async function openLink() {
    const st = await decodeHash(location.hash);
    if (!st) { if (location.hash.startsWith(HASH)) dropHash(); return false; }
    if (!(await P.ready())) return false;
    const rec = playableRec(st.e);
    if (!rec) { dropHash(); return false; }
    linkTarget = rec.id;
    try {
      // A link's texts are set with origin "link": not cleared, so nothing draws them
      // until Run (app.js checks every text it posts).
      if (P.entry().id !== rec.id && !(await P.selectEntry(rec.id))) return false;
      const orig = await originals(rec);
      // What the visitor had here (typed this visit, or kept from before a reload).
      const kept = store.get(`edits:${rec.id}`);
      const had = {};
      for (const f of FILES) {
        if (!fileApplies(rec, f)) continue;
        const now = P.text(f);
        const v = typeof now === "string" ? now : kept && kept.files && kept.files[f];
        if (typeof v === "string" && v !== orig[f]) had[f] = v;
      }
      const differs = Object.keys(had).some((f) => had[f] !== (st.files[f] ?? orig[f]));
      // Which of them were not cleared: a link's code not yet run (a link opened over
      // another), or a kept copy that came back held.
      const keptHeld = heldIn(kept);
      const held = Object.keys(had).filter((f) => !P.cleared(f, had[f]) || (typeof P.text(f) !== "string" && keptHeld(f)));
      if (differs) store.set(`prior:${rec.id}`, { v: 2, files: had, ...(held.length ? { held } : {}) });
      for (const f of FILES) {
        if (!fileApplies(rec, f)) continue;
        const want = st.files[f] ?? orig[f];
        if (typeof want === "string" && P.text(f) !== want) P.setText(f, want, { mark: changedLines(P.text(f), want), source: "link", origin: st.files[f] === undefined ? "shipped" : "none" });
      }
      restored.add(rec.id);
      const edited = FILES.some((f) => fileApplies(rec, f) && P.text(f) !== orig[f]);
      showLinked(edited ? rec.id : null);
      document.documentElement.dataset.link = edited ? "edited" : "entry";
      showPrior();
      dropHash();
      return true;
    } catch { return false; } finally { linkTarget = null; }
  }

  // ---------------------------------------------------------------- link: copy
  const row = document.querySelector("#playground .out-row");
  const linkBtn = document.createElement("button");
  linkBtn.type = "button";
  linkBtn.className = "dl share-link";
  linkBtn.textContent = "link";
  row.append(linkBtn);
  const ownData = () => "owndata" in document.documentElement.dataset;
  // The visible word stays "link"; its name says what the link carries.
  function nameLink() {
    // The name starts with the visible word (WCAG 2.5.3).
    const t = ownData() ? "Link: copies a link to this chart with your code, and your data when it fits (in the link itself; nothing is uploaded)"
      : "Link: copies a link to this chart and your code";
    linkBtn.title = t;
    linkBtn.setAttribute("aria-label", t);
  }
  nameLink();
  new MutationObserver(nameLink).observe(document.documentElement, { attributes: true, attributeFilter: ["data-owndata"] });
  let flashTimer = null;
  function flash(text, ok) {
    linkBtn.textContent = text;
    linkBtn.classList.toggle("ok", !!ok);
    linkBtn.dataset.state = ok ? "copied" : text.replace(/,.*$/, "").replace(/\s+/g, "-");
    linkBtn.dataset.carries = /code only/.test(text) ? "code" : /your data/.test(text) ? "data" : "";
    const status = $("status");
    if (status) status.textContent = `Link ${text}`;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { linkBtn.textContent = "link"; linkBtn.classList.remove("ok"); delete linkBtn.dataset.state; delete linkBtn.dataset.carries; }, 2200);
  }
  async function shareUrl() {
    if (!(await P.ready())) return null;
    const rec = P.entry();
    const orig = await originals(rec);
    const st = { v: 1, e: rec.id };
    // A text still loading (null) counts as unchanged.
    const changed = (f) => fileApplies(rec, f) && typeof P.text(f) === "string" && P.text(f) !== orig[f];
    for (const f of ["skill", "before"]) if (changed(f)) st[KEYS[f]] = P.text(f);
    const data = changed("data") ? P.text("data") : null;
    const url = async (s) => `${pageUrl()}${HASH}${await encodeState(s)}`;
    if (data != null) {
      const withData = await url({ ...st, d: data });
      if (withData.length <= MAX_URL) return { url: withData, withData: true };
    }
    const u = await url(st);
    return u.length <= MAX_URL ? { url: u, noData: data != null } : { tooLong: true };
  }
  // What the confirmation says the link holds.
  function carried(res) {
    if (res.noData) return "code only";
    return res.withData && ownData() ? "with your data" : "";
  }
  // Safari drops the click's user activation while the link is compressed (an await),
  // and then refuses writeText. A ClipboardItem built at once around the promise of the
  // text keeps it: the write starts in the click, the text arrives when it is ready.
  // Where ClipboardItem takes no promise (or is missing), writeText after the await.
  const itemWrite = typeof ClipboardItem === "function" && !!navigator.clipboard && typeof navigator.clipboard.write === "function"
    && (typeof ClipboardItem.supports !== "function" || ClipboardItem.supports("text/plain"));
  linkBtn.addEventListener("click", async () => {
    const asked = shareUrl().catch(() => null);
    let written = null;
    if (itemWrite) {
      const text = asked.then((r) => {
        if (!r || r.tooLong) throw new Error("no link");
        return new Blob([r.url], { type: "text/plain" });
      });
      try { written = navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]); } catch { written = null; }
      // Handled from the start: a refusal can come before the link is ready, and it is only
      // the fallback's cue (below), not an uncaught error.
      if (written) written.catch(() => {});
    }
    const res = await asked;
    if (!res) { flash("no link"); return; }
    if (res.tooLong) { flash("too long"); return; }
    linkBtn.dataset.url = res.url; // for tests and for a copy by hand
    try {
      if (written) {
        try { await written; } catch { await navigator.clipboard.writeText(res.url); }
      } else await navigator.clipboard.writeText(res.url);
      flash(["copied", carried(res)].filter(Boolean).join(", "), true);
    } catch {
      // No clipboard (plain http): the address bar holds it. The tab notes that this hash
      // is its own, so a reload restores the kept edits, not the link's older copy.
      history.replaceState(history.state, "", res.url);
      store.set("own-hash", location.hash);
      flash(["in address bar", carried(res)].filter(Boolean).join(", "));
    }
  });

  // ---------------------------------------------------------------- start: link, else session
  // A hash this tab put in its own address bar (no clipboard) is not a link to open.
  const ownHash = location.hash.startsWith(HASH) && store.get("own-hash") === location.hash;
  if (ownHash) dropHash();
  store.del("own-hash");
  if (location.hash.startsWith(HASH)) openLink();
  else if (store.any()) {
    const open = store.get("open"); // read now: the first "entry" event rewrites it
    P.ready().then(async (ok) => {
      if (ok && open && playableRec(open) && P.entry().id !== open) await P.selectEntry(open);
    });
  }
  window.addEventListener("hashchange", () => { if (location.hash.startsWith(HASH)) openLink(); });

  // ---------------------------------------------------------------- intent preload
  const code = $("code");
  if (P.eager()) {
    let dwell = null;
    const intent = () => { clearTimeout(dwell); if (!P.isLive()) P.ensureLive("intent"); };
    code.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "touch") return;
      clearTimeout(dwell);
      dwell = setTimeout(intent, 150); // resting, not crossing to the chart
    });
    code.addEventListener("pointerleave", () => clearTimeout(dwell));
    code.addEventListener("focus", intent);
  }

  // ---------------------------------------------------------------- loader in Run
  // The bar is what has come in: the bytes the worker has fetched over the total (app.js
  // "bytes" progress), or, before any size is known (a cache without sizes), the stages
  // done over the stages. It never moves on its own. The label counts the seconds so far
  // ("12 s so far"), which cannot be read as the time left.
  const label = document.createElement("span");
  label.className = "run-label";
  label.textContent = run.textContent.trim() || "▶ Run";
  const bar = document.createElement("span");
  bar.className = "run-bar";
  bar.setAttribute("aria-hidden", "true");
  // What Run is doing, for screen readers, ahead of the visible label: its name then
  // holds the visible text too ("Loading Python, ▶ 7 s"; atlas.js: "Stop, ■ 12 s").
  const sr = document.createElement("span");
  sr.className = "run-sr visually-hidden";
  run.replaceChildren(sr, label, bar);
  const runText = label.textContent;
  const load = { on: false, t0: 0, frac: 0, bytes: false, ticker: null };
  const paint = () => bar.style.setProperty("--p", load.frac.toFixed(4));
  function tick() {
    label.textContent = `${Math.floor((performance.now() - load.t0) / 1000)} s so far`;
  }
  function startLoad() {
    if (load.on) return;
    Object.assign(load, { on: true, t0: performance.now(), frac: 0, bytes: false });
    run.classList.add("loading");
    run.classList.remove("nudge");
    sr.textContent = "Loading Python, ";
    bar.classList.remove("done");
    paint();
    tick();
    load.ticker = setInterval(tick, 250);
  }
  function endLoad(ok) {
    if (!load.on) return;
    load.on = false;
    clearInterval(load.ticker);
    load.frac = ok ? 1 : 0;
    paint();
    bar.classList.add("done");
    run.classList.remove("loading");
    sr.textContent = "";
    label.textContent = runText;
    run.dataset.loadMs = String(Math.round(performance.now() - load.t0));
  }
  P.on("progress", ({ key, state, step, steps, bytes, total }) => {
    // The worker's last byte count comes after its last stage: it must not start the
    // counter again (after a Stop's restart nothing would end it).
    if (state === "bytes" && !load.on) return;
    startLoad();
    if (state === "bytes") {
      if (bytes > 0 && total > 0) { load.bytes = true; load.frac = Math.max(load.frac, Math.min(1, bytes / total)); }
    } else if (state === "done" && !load.bytes) load.frac = Math.max(load.frac, step / steps);
    paint();
    if (state === "done" && step >= steps) endLoad(true);
  });
  P.on("live", () => { endLoad(true); if (!P.untrusted()) run.classList.remove("nudge"); });
  // ensureLive() sets html[data-py-start] before the manifest and worker are fetched:
  // the bar starts at once. A failed start ends in #run-state[data-state="failed"].
  new MutationObserver(() => { if (document.documentElement.dataset.pyStart && !P.isLive()) startLoad(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-py-start"] });
  new MutationObserver(() => { if ($("run-state").dataset.state === "failed") endLoad(false); })
    .observe($("run-state"), { attributes: true, attributeFilter: ["data-state"] });

  // ---------------------------------------------------------------- service worker
  // Registered only where it can work (a secure context), after the first live start,
  // when the browser is idle; at once when a worker already controls the page (a return
  // visit), so a new build's worker replaces the old one.
  // The build id and the Pyodide version come from the page itself (no manifest fetch).
  function registerSW() {
    const meta = document.querySelector('meta[name="build-id"]');
    // The digest the service worker checks the manifest against before it trusts any
    // hash in it (sw.js header): fixed in the worker's URL, which no page script rewrites.
    const digest = document.querySelector('meta[name="files-digest"]');
    const cdn = String(config.pyodide_cdn || "");
    const py = (/\/v([^/]+)\/full\/$/.exec(cdn) || [])[1];
    if (!("serviceWorker" in navigator) || !window.isSecureContext || !meta || !digest || !py) return;
    const q = new URLSearchParams({ b: meta.content, py, cdn, h: digest.content });
    navigator.serviceWorker.register(`sw.js?${q}`, { scope: "./" }).catch(() => {});
  }
  const later = (fn) => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 5000 }) : fn()), 3000);
  P.on("live", () => later(registerSW));
  if ("serviceWorker" in navigator && navigator.serviceWorker.controller) registerSW();
  // What the draws used, for the service worker to keep (sw.js "keep"): on a first visit
  // the Python worker starts before the service worker exists, and its fetches pass it by.
  const used = { urls: new Set(), packages: new Set() };
  function keep() {
    const c = "serviceWorker" in navigator && navigator.serviceWorker.controller;
    if (!c || !used.urls.size) return;
    c.postMessage({ type: "keep", urls: [...used.urls], packages: [...used.packages] });
  }
  P.on("result", ({ entry }) => {
    const m = P.manifest();
    const rec = m && m.entries.find((e) => e.id === entry);
    if (!rec || rec.kind !== "plate") return;
    for (const f of rec.data_files || []) used.urls.add(f.url);
    if (rec.variants.skill.prerender) used.urls.add(rec.variants.skill.prerender);
    for (const n of rec.needs || []) used.packages.add(n);
    keep();
  });
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("controllerchange", keep);

  // ---------------------------------------------------------------- strip
  const stripEl = $("pg-pattern");
  const thumbs = [...stripEl.querySelectorAll(".thumb")];
  stripEl.setAttribute("role", "toolbar");
  // Only the shown shelf's thumbnails take part (atlas.js hides the other shelf's).
  const shownThumbs = () => thumbs.filter((t) => t.getClientRects().length > 0);
  let openTimer = null;
  const strip = {
    // One tab stop: the open chart's thumbnail (or the focused one while arrowing).
    sync(scroll) {
      const vis = shownThumbs(); // the open shelf's (atlas.js)
      const on = vis.find((t) => t.getAttribute("aria-pressed") === "true") || vis[0];
      const focused = vis.includes(document.activeElement) ? document.activeElement : on;
      for (const t of thumbs) t.tabIndex = t === focused ? 0 : -1;
      if (scroll && on) strip.reveal(on);
    },
    // Scroll the strip (only the strip, never the page) so a thumbnail is in view and
    // clear of the fades at its ends.
    reveal(t) {
      const s = stripEl.getBoundingClientRect(), r = t.getBoundingClientRect();
      const pad = 44, fade = 44;
      let dx = 0;
      if (r.left < s.left + pad) dx = r.left - s.left - pad;
      else if (r.right > s.right - fade) dx = r.right - (s.right - fade);
      if (dx) stripEl.scrollBy({ left: dx, behavior: reduceMotion.matches ? "auto" : "smooth" });
    },
  };
  stripEl.addEventListener("keydown", (e) => {
    const vis = shownThumbs();
    const i = vis.indexOf(document.activeElement);
    if (i < 0) return;
    const n = vis.length;
    const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const t = vis[to];
    for (const x of thumbs) x.tabIndex = x === t ? 0 : -1;
    t.focus({ preventScroll: true });
    strip.reveal(t);
    // The chart follows the focus once the keys rest (holding an arrow skims the strip).
    clearTimeout(openTimer);
    openTimer = setTimeout(() => { if (document.activeElement === t && t.getAttribute("aria-pressed") !== "true") t.click(); }, 220);
  });
  stripEl.addEventListener("focusout", (e) => { if (!stripEl.contains(e.relatedTarget)) strip.sync(false); });
  strip.sync(false);
})();
