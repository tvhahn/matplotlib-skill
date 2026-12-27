// Page logic for the playground (#playground): the skill's pattern templates in an editor.
// Static first (pre-rendered chart, code, checker result). Python loads in a Web Worker:
// on desktop when the playground comes within one viewport height (at load, since it is
// at the top of the page), on phones and Save-Data behind a Start button, and anywhere
// on a press of Run. Every Run redraws the chart and re-runs the skill's checker.
// #run-state carries data-state (loading, ready, running, ok, error, restarted, stopped,
// failed)
// so tests read the state, not the wording.
//
// Public API: window.Playground, for feature scripts (scrub.js and the like). build.py
// tags every other src/js file after app.js, so they can use it at once. Files are
// "skill" (skill.py), "before" (plain.py) and "data" (the data file; null for an .npz).
//
//   Playground.entry()            the open entry's manifest record; { id } before the
//                                 manifest has loaded
//   Playground.manifest()         manifest.json, or null before it has loaded
//   Playground.ready()            Promise<boolean>: the manifest and the open entry's
//                                 texts are loaded (fetches them; never starts Python)
//   Playground.text(file)         the current text of a file of the open entry
//                                 (the editor's text before ready())
//   Playground.setText(file, value, { mark, run, fast, preview, source })
//                                 replace a file's text. mark: line numbers to mark
//                                 "changed", or true for the lines that differ. run: true
//                                 redraws (starting Python if needed); fast: true skips the
//                                 checker for that redraw (see run). preview: true paints
//                                 the editor without touching the textarea (scrubbing;
//                                 finish with Playground.editor.commit). Emits "text".
//   Playground.file()             the file shown in the editor
//   Playground.showFile(file)     Promise: show a file (needs ready())
//   Playground.selectEntry(id, { autoRun })
//                                 Promise<boolean>: open an entry (needs ready()). Live,
//                                 an entry opened for the first time is drawn; autoRun:
//                                 false opens it without drawing (the caller runs it).
//   Playground.originals(id)      Promise of an entry's shipped texts { skill, before,
//                                 data } (the open entry when id is left out; null for
//                                 an unknown id). Never starts Python.
//   Playground.eager()            true where a keystroke or the pointer resting on the
//                                 code may start Python: not on phones and tablets
//                                 (narrow or touch-only screens), Save-Data or reduced-data
//   Playground.run({ script, reason, quiet, fast })
//                                 Promise of the outcome: { ok, result } | { ok: false,
//                                 error } | { superseded: true } | { dropped: true } |
//                                 { notLive: true } | { held: true } (a "run" plate, below) |
//                                 { ok: false, cancelled: true } (stopped, see stop()).
//                                 Latest wins: one render is in flight;
//                                 a newer request for the same entry and script replaces a
//                                 queued one (which resolves superseded and never runs). A
//                                 finished run's chart is shown even when a newer one is
//                                 queued (so the chart follows a drag); its error is dropped
//                                 then. Before Python is live it starts Python and resolves
//                                 notLive; the live start draws the current texts.
//                                 reason "type" or "scrub" makes errors quiet (see live
//                                 typing below). fast: true skips the skill's checker (the
//                                 badge keeps the last checked counts): a scrub's frames.
//   Playground.ensureLive(reason) Promise: start Python once (reason goes to
//                                 html[data-py-start])
//   Playground.isLive()           boolean
//   Playground.on(event, fn)      subscribe; returns an unsubscribe function. Events:
//     "result" { entry, script, reason, checked, counts, issues, size_px, ms, url }
//                                 plain.py is drawn (on opening an entry, or at the live
//                                 start) only while its tab is shown.
//     "error"  { entry, script, reason, quiet, error: { message, line, traceback } }
//     "entry"  { id, rec }        after an entry is open (texts loaded, chrome updated),
//                                 the first one included (when ready() resolves)
//     "progress" { key, label, state, step, steps, ms }   Python loading: state "start" or
//                                 "done" per stage; step counts the stages done (0..steps)
//     "live"   { versions, pyodide }   after Python is live and the open entry is drawn
//     "text"   { entry, file, value, source }   source: edit, api, scrub, preset, reset
//   Playground.editor             the DemoEditor instance (editor.js)
//   Playground.stop()             stop a long draw (a "run" plate's), as Run does while one
//                                 draws: the worker is terminated and a fresh one started;
//                                 the draw resolves { cancelled: true } and the run state
//                                 becomes "stopped". false when no such draw is in flight.
//                                 Opening another chart during one stops it the same way.
//   Playground.stoppable()        true while such a draw is in flight
//   Playground.proof()            Promise: the skill's proof sheet (scripts/proof.py) of
//                                 the chart on view, drawn live: { ok, png, size_px,
//                                 numbers, saved_mm, smallest_pt, ms, name, issues,
//                                 counts } or { ok: false, error }. proof.js.
//   Playground.prepareProof()     Promise<{ ok } | { ok: false, held | error }>: what a
//                                 press of proof does first (start Python, draw the code)
//   Playground.drawn()            the picture on view is a live draw of the code on view
//   Playground.held(id)           a file of that entry holds a text that is not cleared
//                                 ("Cleared texts" below; untrusted(id) is the old name)
//   Playground.cleared(file, text)  that text may be posted to the worker
//   setText's opts.origin         "visitor", "derived" (from opts.from, else the text it
//                                 replaces), "shipped" or "none"; with no origin, a
//                                 source of "edit" or "scrub" is "derived", else "none"
//
// Atlas plates (manifest entries with kind "plate"; contract in demo/README.md): the
// editor holds the plate file byte for byte (its tab is named <slug>.py) and the worker
// runs it as written in a mirror of the repo. A plate has no plain.py; its data tab is
// its main data file when that is text and small (data_tab "edit"; the text is fetched
// only when the tab is opened or a live draw needs it), a read-only listing for an .npz
// ("listing"), or hidden ("none"). Its `live` policy decides what redraws it: "type" as
// for patterns; "pause" redraws typing after LIVE_PAUSE_MS and without the checker (Run
// checks); "run" draws only on Run or a preset (not on opening, typing, scrubbing, Reset
// or the live start unless that start was a Run), and an edit waiting for Run puts the
// lamp border on Run (#run.nudge). Each draw has the entry's own watchdog (watchdog_ms);
// packages a plate needs (needs: ["scipy"]) are loaded first, with their own timeout.
"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const section = $("playground");
  const config = JSON.parse($("config").textContent);
  const BASE = new URL(".", location.href).href;
  const STAGES = ["runtime", "packages", "seaborn", "code", "fonts"];
  const START_TIMEOUT_MS = 180000;
  const RUN_TIMEOUT_MS = 20000;      // a pattern's watchdog; a plate has its own
  const LOAD_TIMEOUT_MS = 180000;    // loading a package a plate needs (scipy)

  // ------------------------------------------------------------------ state
  let manifest = null;
  const state = {
    entry: config.hero,
    file: "skill",          // tab shown in the editor
    script: "skill",        // which script the output shows (the data tab runs the last script)
    texts: {},              // entryId -> { skill, before, data } as edited (data null for .npz)
    originals: {},          // entryId -> { skill, before, data } as shipped
    listings: {},           // entryId -> read-only text shown in the data tab of an .npz entry
    results: {},            // entryId -> { skill, before } latest successful live result
    live: false,
  };
  const blobUrls = new Set();
  const keptEdits = new Set(); // entries whose kept edits (a reload's) are not drawn yet
  // Cleared texts. The rule is about the text, never the chart's id: a text is posted to
  // the worker only if it is cleared, and callRender checks the exact strings it is about
  // to post (the code and the data text) in the tick it posts them. Per file kind
  // ("skill", "before", "data"), a text is cleared when it is
  //   - shipped (any entry's original text, added as it loads);
  //   - on the bench when the visitor presses Run (the button or Ctrl+Enter: every file of
  //     the open entry; nothing else clears, not a chip, a preset, a proof or the live start);
  //   - made by the visitor from a cleared text: a keystroke, a paste, a scrub, a chip whose
  //     base text was cleared (the chip's edit is shipped), Reset (the shipped texts);
  //   - the visitor's own file and the code written for it (owndata.js, origin "visitor"),
  //     or a kept copy of texts that were cleared when kept (share.js keeps which were not).
  // Anything else is not cleared: a link's texts, a kept copy of them, a restored stash of
  // them (owndata's sample texts, "your edits") and setText with no origin. Every text that
  // reaches the bench goes through put(), which records that; a cleared text stays cleared
  // for the visit. While any file of the open entry holds a text that is not cleared, the
  // bench is held: #run-state "held", the lamp border on Run, no draw until Run.
  const cleared = { skill: new Set(), before: new Set(), data: new Set() };
  const isCleared = (file, text) => text == null || cleared[file].has(text);
  const clear = (file, text) => { if (typeof text === "string") cleared[file].add(text); };
  const benchFiles = (rec) => ["skill", ...(hasBefore(rec) ? ["before"] : []), "data"];
  function benchHeld(id = state.entry) {
    const t = state.texts[id], rec = entryRec(id);
    if (!t || !rec) return false;
    return benchFiles(rec).some((f) => !isCleared(f, t[f]));
  }
  const isUntrusted = (id = state.entry) => benchHeld(id);
  // Run pressed: what is on the bench now is the visitor's.
  function approveBench() {
    const t = texts(), rec = entryRec();
    if (!t || !rec) return;
    const was = benchHeld();
    for (const f of benchFiles(rec)) clear(f, t[f]);
    if (was) emit("trust", { entry: state.entry });
    syncHold();
  }
  // The run line and Run's border follow the bench.
  function syncHold() {
    if (!bootDone) return;
    if (benchHeld()) holdForRun();
    else if ($("run-state").dataset.state === "held") { restLine(); if (state.live) $("run").classList.remove("nudge"); }
  }
  // The one way a text reaches the bench (the open entry's file). how: "shipped",
  // "visitor" (clears it), "derived" (clears it when `from`, the text it was made from, is
  // cleared; `from` defaults to the text it replaces), or "none" (a link, a restored stash,
  // an unlabelled API call: clears nothing).
  function put(file, value, how = "none", from) {
    const t = texts();
    const prev = t ? t[file] : (file === "skill" ? editor.value : null);
    if (how === "shipped" || how === "visitor") clear(file, value);
    else if (how === "derived" && isCleared(file, from === undefined ? prev : from)) clear(file, value);
    if (t) t[file] = value;
  }
  let booted = null;      // boot(): the manifest and the first entry's code, loaded once
  let bootDone = false;   // boot() has resolved true

  // ------------------------------------------------------------------ events
  const listeners = { result: new Set(), error: new Set(), entry: new Set(), live: new Set(), text: new Set(), progress: new Set(), trust: new Set() };
  function emit(event, detail) {
    for (const fn of listeners[event]) {
      try { fn(detail); } catch (err) { console.error(`Playground "${event}" listener:`, err); }
    }
  }
  // Wrap a handler that needs the manifest: load it first (no Python), then run it.
  const needs = (fn) => (...args) => boot().then((ok) => (ok ? fn(...args) : undefined));

  // #status is a visually hidden live region; #run-state is the quiet line under the editor.
  const status = $("status");
  const setStatus = (text) => { status.textContent = text; };
  // A chip's hint takes the quiet states' place (app.js applyPreset).
  const runState = (t, st) => {
    const el = $("run-state");
    const quietState = st === "ok" || st === "ready" || st === "idle" || (!st && !t);
    el.textContent = chipHint && quietState ? chipHint : t;
    el.classList.toggle("hint", !!chipHint && quietState);
    if (st) el.dataset.state = st;
  };
  const entryRec = (id = state.entry) => manifest && manifest.entries.find((e) => e.id === id);
  const hasBefore = (rec) => !!(rec && rec.variants && rec.variants.before);
  const isPlate = (rec) => !!rec && rec.kind === "plate";
  const isNpz = (rec) => !!rec && (rec.data_kind === "npz" || /\.npz$/i.test(rec.data_as || ""));
  // The data tab holds editable text: a pattern's CSV, or a plate's small text file.
  const dataIsText = (rec) => !!rec && (isPlate(rec) ? rec.data_tab === "edit" : !isNpz(rec));
  const policy = (rec) => (isPlate(rec) && rec.live) || "type";
  const watchdog = (rec) => (rec && rec.watchdog_ms) || RUN_TIMEOUT_MS;
  const baseName = (p) => String(p || "").split("/").pop();
  const dataName = (rec = entryRec()) => baseName(rec ? rec.data_as : "data.csv") || "data.csv";
  const skillName = (rec = entryRec()) => (isPlate(rec) ? `${rec.id}.py` : "skill.py");
  const fileName = (script) => (script === "skill" ? skillName() : script === "before" ? "plain.py" : dataName());
  const playable = () => manifest.entries.filter((e) => e.playground !== false);
  const groupOf = (rec) => rec.group || baseName(rec.pattern_file || rec.pattern).replace(/\.md$/, "");

  // ------------------------------------------------------------------ editor
  const editor = window.DemoEditor.create({
    textarea: $("code"), hl: $("hl"), gutter: $("gutter"),
    onRun: () => { approveBench(); run({ reason: "run" }); },
    onChange: (e) => {
      const t = texts();
      // Typing while a newly opened entry's texts load edits the old entry's code, which
      // is about to be replaced: it is not the new entry's text (nor kept under its name).
      if (!t && bootDone) return;
      if (!t) typedBeforeBoot = true;
      // A keystroke (or a paste) makes a text from the one on the bench: cleared when that
      // was. An undo or redo brings back a text from the browser's history, which may hold a
      // link's text from before a Reset: cleared only if it already was.
      const history = !!e && /^history(Undo|Redo)$/.test(e.inputType || "");
      if (t && !$("code").readOnly) put(state.file, editor.value, history ? "none" : "derived");
      updateDirty();
      syncHold();
      emit("text", { entry: state.entry, file: state.file, value: editor.value, source: "edit" });
      edited();
      if (state.live) scheduleLive();
      else if (onDemandEdit && !livePromise) ensureLive("edit"); // typing is asking for Python
      syncStale();
    },
  });
  // The browser may restore a textarea's text on reload (a link's, say): only text that
  // starts as the markup's own, the shipped code, and is then typed on counts as typed.
  const startedShipped = $("code").value === $("code").defaultValue;
  let typedBeforeBoot = false;
  editor.set($("code").value, "python");
  // The first view opens at the plate's first adaptable line (the build's adapt_line,
  // after the PEP 723 header and the docstring), without focusing the code.
  if (Number($("code").dataset.firstLine) > 1) editor.top(Number($("code").dataset.firstLine));
  if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) $("run").title = "Run (⌘ + Enter)";

  const texts = () => state.texts[state.entry];
  function updateDirty() {
    const t = texts(), o = state.originals[state.entry];
    const dirty = !!(t && o && (t.skill !== o.skill || t.before !== o.before || t.data !== o.data));
    $("dirty").hidden = !dirty;
    const rec = entryRec();
    const lit = litChip(rec);
    for (const b of section.querySelectorAll("#preset-list .preset")) b.setAttribute("aria-pressed", String(b.dataset.preset === lit));
    // The form's name stays while the code is the plate's (as shipped, or one of its
    // chips on the shipped code); edited beyond that, it is no longer that plate's.
    const own = !!(t && o && rec && t.skill !== o.skill && !(rec.presets || []).some((p) => t.skill === applyEdits(o.skill, p.edits)));
    section.classList.toggle("code-own", own);
  }

  // ------------------------------------------------------------------ tabs
  function showFile(file) {
    const t = texts();
    const rec = entryRec();
    if (!t) return;
    if (file === "before" && !hasBefore(rec)) file = "skill";
    state.file = file;
    for (const b of section.querySelectorAll(".tab")) {
      const on = b.dataset.file === file;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    $("editor").setAttribute("aria-labelledby", `tab-${file}`);
    if (file === "data" && isNpz(rec)) {
      editor.set(state.listings[rec.id] || "", "text", { readOnly: true });
      runState(`${dataName(rec)} is binary: read only.`);
      return;
    }
    if (file === "data" && t.data == null && dataIsText(rec)) {
      // A plate's data text loads when its tab is first opened.
      editor.set("", "csv", { readOnly: true });
      ensureData(rec).then(() => { if (state.entry === rec.id && state.file === "data") showFile("data"); })
        .catch((err) => runState(`Could not load ${dataName(rec)}: ${err.message}`));
      return;
    }
    editor.set(t[file], file === "data" ? "csv" : "python");
    if (file !== "data") showOutput(file);
  }
  const tabs = [...section.querySelectorAll(".tab")];
  tabs.forEach((b) => {
    b.addEventListener("click", needs(() => showFile(b.dataset.file)));
    b.addEventListener("keydown", needs((e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const shown = tabs.filter((x) => !x.hidden);
      const i = shown.indexOf(b);
      const next = shown[(i + (e.key === "ArrowRight" ? 1 : shown.length - 1)) % shown.length];
      next.focus();
      showFile(next.dataset.file);
    }));
  });
  // The switch under the chart: with the skill, or plain matplotlib (the same as the tabs).
  for (const b of section.querySelectorAll(".sw")) {
    b.addEventListener("click", needs(() => { showFile(b.dataset.file); }));
  }

  // ------------------------------------------------------------------ output
  // Same text as the build's badge_text(): "✓ clean" only with nothing at all, else the
  // non-zero counts (a warning gets no tick beside it). A warning on shipped code (the
  // entry's own text, or it with one of its chips) is a note the skill ships with: "2
  // notes", in grey; on the visitor's own edits (code or data) it is "2 warn", in amber.
  function countsText(c, own = ownBench()) {
    if (c.ERROR === 0 && c.STYLE === 0 && c.WARN === 0) return "✓ clean";
    const parts = [];
    if (c.ERROR) parts.push(`${c.ERROR} error${c.ERROR === 1 ? "" : "s"}`);
    if (c.STYLE) parts.push(`${c.STYLE} style`);
    if (c.WARN) parts.push(own ? `${c.WARN} warn` : `${c.WARN} note${c.WARN === 1 ? "" : "s"}`);
    return parts.join(" · ");
  }
  // The visitor's own edits are on the bench: the script on view is neither shipped nor
  // shipped plus one chip, or the data is not the shipped data (an edit, your CSV).
  function ownBench() {
    const t = texts(), o = state.originals[state.entry], rec = entryRec();
    if (!t || !o || !rec) return false;
    const s = state.script;
    const code = t[s] === o[s] || (s === "skill" && (rec.presets || []).some((p) => t.skill === applyEdits(o.skill, p.edits)));
    const data = t.data == null || o.data == null || t.data === o.data;
    return !(code && data);
  }
  let shownCheck = null; // the counts and issues of the picture on view
  function showChecker(counts, issues) {
    shownCheck = { counts, issues };
    const el = $("check-count");
    const own = ownBench();
    el.textContent = countsText(counts, own);
    const clean = counts.ERROR === 0 && counts.STYLE === 0 && counts.WARN === 0;
    const warnOnly = !clean && !(counts.ERROR > 0 || counts.STYLE > 0);
    el.classList.toggle("clean", clean);
    el.classList.toggle("dirty", counts.ERROR > 0 || counts.STYLE > 0);
    el.classList.toggle("warned", warnOnly && own);
    el.classList.toggle("noted", warnOnly && !own);
    const ul = $("issues");
    ul.replaceChildren();
    ul.hidden = !issues.length;
    // Warnings alone (a plate ships with some) wait behind the badge: its count is on
    // view, the lines show while the badge is pointed at or focused (CSS), and the proof
    // sheet lists them too. An error or a style finding shows its lines at once.
    const onAsk = issues.length > 0 && issues.every((i) => i.severity === "WARN");
    ul.classList.toggle("on-ask", onAsk);
    if (onAsk) el.tabIndex = 0; else el.removeAttribute("tabindex");
    for (const i of issues) {
      const li = document.createElement("li");
      const s = document.createElement("span");
      s.className = `sev sev-${i.severity.toLowerCase()}`; s.textContent = i.severity;
      li.append(s, " ", i.message);
      ul.append(li);
    }
  }
  // The build-time image for a variant.
  function prerender(rec, script) {
    const v = rec.variants[script];
    return v && v.prerender ? { src: v.prerender, size: v.size_px || [0, 0] } : null;
  }

  // The chart changes with a short cross-fade and no layout shift: the old picture is
  // copied to a ghost <img> stacked on top (same box), the new one decodes underneath,
  // then the ghost fades out. Reduced motion: a plain swap.
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ghost = document.createElement("img");
  ghost.className = "ghost"; ghost.alt = ""; ghost.hidden = true;
  ghost.setAttribute("aria-hidden", "true");
  $("out-img").after(ghost);
  // setImage resolves once #out-img holds the new src (or a newer swap replaced it); the
  // fade finishes on its own. A run announces its result after that, so whoever hears
  // of a result ("result", __demo.last) finds the new picture in #out-img.
  let swapSeq = 0;
  async function setImage(src, size, alt) {
    const img = $("out-img");
    img.alt = alt;
    if (img.getAttribute("src") === src) return;
    const seq = ++swapSeq;
    const fade = !reduceMotion.matches && img.complete && img.naturalWidth > 0;
    if (fade) {
      ghost.classList.remove("fading");
      ghost.width = img.width; ghost.height = img.height;
      ghost.src = img.currentSrc || img.src;
      ghost.hidden = false;
      await ghost.decode().catch(() => {});
      if (seq !== swapSeq) return;
    }
    img.src = src;
    img.width = size[0]; img.height = size[1];
    if (fade) fadeIn(img, seq);
  }
  async function fadeIn(img, seq) {
    await img.decode().catch(() => {});
    if (seq !== swapSeq) return;
    ghost.classList.add("fading");
    setTimeout(() => { if (seq === swapSeq) { ghost.hidden = true; ghost.removeAttribute("src"); } }, 260);
  }

  // Show the live result for a script if there is one, else the build-time pre-render.
  function showOutput(script) {
    const rec = entryRec();
    if (script === "before" && !hasBefore(rec)) script = "skill";
    state.script = script;
    $("out-label").textContent = fileName(script);
    for (const b of section.querySelectorAll(".sw")) b.setAttribute("aria-pressed", String(b.dataset.file === script));
    const live = state.results[state.entry] && state.results[state.entry][script];
    const img = $("out-img");
    let swapped = Promise.resolve();
    const prefix = isPlate(rec) ? "" : script === "skill" ? "With the skill: " : "Plain matplotlib: ";
    if (live) {
      swapped = setImage(live.url, live.size_px, prefix + live.alt);
      showChecker(live.counts, live.issues);
      $("timing-ms").textContent = ` · ${live.ms} ms`;
      $("timing").title = live.timing;
    } else if (rec) {
      const v = rec.variants[script];
      const pre = prerender(rec, script);
      if (pre) swapped = setImage(pre.src, pre.size, prefix + (v.alt || ""));
      else img.alt = prefix + (v.alt || "");
      showChecker(v.counts, v.issues);
      $("timing-ms").textContent = "";
      $("timing").title = `Pre-rendered at build time by matplotlib ${manifest.native_versions.matplotlib}`;
    }
    $("out").classList.remove("stale");
    errorOn = false;
    $("timing").classList.remove("on-error");
    $("out-msg").hidden = true;
    $("run-error").hidden = true;
    $("dl-png").disabled = !live;
    $("dl-svg").disabled = !state.live;
    syncStale();
    return swapped;
  }

  // The picture and its badge belong to the code that drew them. When the code on view is
  // not what drew the picture (or, before a live draw, not the shipped code the build
  // drew), the picture is dimmed (#out.behind) and the badge, its list and the timing are
  // blank, until that code is drawn: after a reload with kept edits, a link, a Stop, an
  // edit to a "run" plate, typing before Python. Not while a draw of the code is on its
  // way (typing's short wait, a draw in flight or queued, a pending error), so live typing
  // does not flicker. A failed draw has its own state (#out.stale, showError).
  let errorOn = false;
  const textsKey = (x, script) => `${x[script]}\u0000${x.data}`;
  function pictureKey() {
    const e = state.entry, s = state.script;
    if (state.results[e] && state.results[e][s]) return lastDrawn[`${e}/${s}`];
    const o = state.originals[e];
    return o ? textsKey(o, s) : null;
  }
  function syncStale() {
    const t = texts();
    if (!t || !bootDone) return;
    const e = state.entry;
    const coming = !!liveTimer || !!pendingError || (sched.inflight && sched.inflight.entry === e)
      || sched.queue.some((q) => q.entry === e);
    const behind = !errorOn && !coming && textsKey(t, state.script) !== pictureKey();
    const was = $("out").classList.contains("behind");
    $("out").classList.toggle("behind", behind);
    $("timing").classList.toggle("behind", behind);
    const badge = $("check-count");
    if (behind) {
      badge.textContent = "";
      badge.classList.remove("clean", "dirty", "warned", "noted");
      badge.removeAttribute("tabindex");
      $("issues").hidden = true;
    } else if (was && !errorOn && shownCheck) showChecker(shownCheck.counts, shownCheck.issues);
    // A dimmed picture has its reason in view: on the panel too (CSS shows it on one
    // column only, where the run line sits under the chips, off the figure).
    const why = !behind ? "" : benchHeld() ? LINK_HELD : keptEdits.has(e) && !state.live ? KEPT : "";
    $("out-why").textContent = why;
    $("out-why").hidden = !why;
    if (!state.live && why === KEPT && /^(idle)$/.test($("run-state").dataset.state || "") && !chipHint) restLine();
  }

  // ------------------------------------------------------------------ entries
  function npzListing(rec) {
    const rows = (rec.npz_listing || []).map((a) => [a.name, a.dtype, `(${(a.shape || []).join(", ")}${(a.shape || []).length === 1 ? "," : ""})`]);
    const w = [4, 5].map((min, k) => Math.max(min, ...rows.map((r) => r[k].length)));
    const lines = [
      `# ${dataName(rec)}: binary NumPy archive, shown as a read-only listing.`,
      `# The script reads it with np.load("${rec.data_as}").`,
      "",
      `${"name".padEnd(w[0])}  ${"dtype".padEnd(w[1])}  shape`,
      ...rows.map((r) => `${r[0].padEnd(w[0])}  ${r[1].padEnd(w[1])}  ${r[2]}`),
    ];
    if (!rows.length) lines.push("(no listing in this build)");
    return lines.join("\n") + "\n";
  }

  const fetchText = async (rel) => { const r = await fetch(rel); if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`); return r.text(); };
  // One load per entry: opening it and asking for its shipped texts at the same moment
  // share one fetch, so a text set in between is never overwritten by a second load.
  const textLoads = new Map();
  function loadTexts(rec) {
    if (state.texts[rec.id]) return Promise.resolve();
    if (!textLoads.has(rec.id)) {
      textLoads.set(rec.id, fetchTexts(rec).finally(() => textLoads.delete(rec.id)));
    }
    return textLoads.get(rec.id);
  }
  async function fetchTexts(rec) {
    const get = fetchText;
    const [skill, before, data] = await Promise.all([
      get(rec.variants.skill.script),
      hasBefore(rec) ? get(rec.variants.before.script) : Promise.resolve(""),
      // A plate's data text is not fetched on opening (ensureData).
      isNpz(rec) || isPlate(rec) ? Promise.resolve(null) : get(rec.data),
    ]);
    if (isNpz(rec)) state.listings[rec.id] = npzListing(rec);
    state.originals[rec.id] = { skill, before, data };
    state.texts[rec.id] = { skill, before, data };
    clear("skill", skill); clear("before", before); clear("data", data);
  }
  // A plate's data text (data_tab "edit"), fetched once: when its tab is opened, a live
  // draw needs it, or the API asks for the shipped texts. A text set meanwhile (a link,
  // a kept edit) is kept.
  const dataLoads = new Map();
  function ensureData(rec) {
    if (!isPlate(rec) || !dataIsText(rec)) return Promise.resolve();
    const o = state.originals[rec.id];
    if (!o || o.data != null) return Promise.resolve();
    if (!dataLoads.has(rec.id)) {
      dataLoads.set(rec.id, fetchText(rec.data).then((text) => {
        state.originals[rec.id].data = text;
        clear("data", text);
        const t = state.texts[rec.id];
        if (t.data == null) t.data = text;
        updateDirty();
      }).catch((err) => { dataLoads.delete(rec.id); throw err; }));
    }
    return dataLoads.get(rec.id);
  }

  function renderPresets(rec) {
    const list = $("preset-list");
    list.replaceChildren();
    for (const p of rec.presets || []) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "ps-chip preset"; b.dataset.preset = p.id; b.textContent = p.label;
      b.setAttribute("aria-pressed", "false");
      if (p.hint) b.title = p.hint;
      list.append(b);
    }
    list.closest(".presets").hidden = !(rec.presets || []).length;
  }

  // The picker: one thumbnail per pattern group, and a <select> of that group's entries
  // (shown only when the group has more than one).
  function fillPicker(id) {
    const rec = entryRec(id);
    const g = groupOf(rec);
    for (const c of section.querySelectorAll("#pg-pattern [data-group]")) c.setAttribute("aria-pressed", String(c.dataset.group === g));
    const sel = $("pg-entry");
    const members = playable().filter((e) => groupOf(e) === g);
    if ([...sel.options].map((o) => o.value).join() !== members.map((e) => e.id).join()) {
      sel.replaceChildren(...members.map((e) => new Option(e.label, e.id)));
    }
    sel.value = id;
    sel.hidden = members.length < 2;
  }

  // Per-entry chrome: the plain.py tab and the switch exist only with a before script;
  // the data tab and download are named after the file the script reads.
  function entryChrome(rec) {
    const before = hasBefore(rec);
    $("tab-before").hidden = !before;
    $("switch").hidden = !before;
    // On a phone ".py" is visually hidden (CSS), so the file tabs, "+ csv", Reset and Run
    // fit one strip; the tab's text, and so its name, stays the whole file name.
    const sn = skillName(rec), name = document.createElement("span"), py = document.createElement("span");
    name.className = "tab-name"; name.textContent = sn.replace(/\.py$/, "");
    py.className = "tab-py"; py.textContent = ".py";
    $("tab-skill").replaceChildren(name, py);
    $("out-label").textContent = skillName(rec);
    // On a phone the stem and extension are visually hidden and the tab reads "data" (CSS
    // ::after), so both tabs fit the strip beside Reset and Run; its name (aria-label),
    // title and text stay the whole file name.
    const dn = dataName(rec), dot = dn.lastIndexOf(".");
    const stem = document.createElement("span");
    stem.className = "tab-stem";
    stem.textContent = dot > 0 ? dn.slice(0, dot) : dn;
    const ext = document.createElement("span");
    ext.className = "tab-ext";
    ext.textContent = dot > 0 ? dn.slice(dot) : "";
    $("tab-data").replaceChildren(stem, ext);
    $("tab-data").setAttribute("aria-label", dn);
    $("tab-data").title = dn;
    $("tab-data").hidden = isPlate(rec) && rec.data_tab === "none";
    $("dl-data").textContent = dataName(rec);
    $("dl-data").hidden = !rec.data;
    $("dl-svg").hidden = isPlate(rec) && !rec.svg;
    $("run").classList.remove("nudge");
  }

  async function selectEntry(id, opts = {}) {
    const rec = entryRec(id);
    if (!rec) return false;
    fillPicker(id);
    clearPendingError();
    chipHint = "";
    clearTimeout(liveTimer); liveTimer = null;
    if (/^(pending|held)$/.test($("run-state").dataset.state || "")) restLine();
    if (sched.inflight && sched.inflight.entry !== id) stopDraw("leave");
    state.entry = id;
    try { await loadTexts(rec); } catch (err) { runState(`Could not load the code: ${err.message}`); return false; }
    if (state.entry !== id) return false;
    entryChrome(rec);
    renderPresets(rec);
    if (isUntrusted(id)) holdForRun();
    const res = state.results[id] || {};
    showFile("skill");
    if (rec.adapt_line > 1) editor.top(rec.adapt_line);
    updateDirty();
    emit("entry", { id, rec });
    // An "entry" listener may move on at once to another entry (your data does, from a
    // chart that cannot draw the file to a sibling that can): then this one is not drawn.
    await null;
    if (state.entry !== id) return true;
    // Live: draw both scripts for an entry the first time it is opened.
    if (opts.autoRun !== false && state.live && !res.skill && policy(rec) !== "run") await drawEntry(id);
    return true;
  }
  // plain.py is drawn only while its tab is shown: a feature that hides it (your own
  // data, which plain.py cannot read) saves a run that is bound to fail.
  const beforeShown = (id) => hasBefore(entryRec(id)) && !$("tab-before").hidden;
  async function drawEntry(id) {
    await run({ script: "skill", reason: "entry" });
    if (state.entry === id && beforeShown(id)) await run({ script: "before", quiet: true, reason: "entry" });
  }
  section.querySelector("#pg-pattern").addEventListener("click", needs((e) => {
    const c = e.target.closest("[data-group]");
    if (!c) return;
    const first = playable().find((x) => groupOf(x) === c.dataset.group);
    if (first && groupOf(entryRec()) !== c.dataset.group) selectEntry(first.id);
  }));
  $("pg-entry").addEventListener("change", needs((e) => selectEntry(e.target.value)));

  // ------------------------------------------------------------------ presets
  // Chips ("Try"): one is lit at a time, the one whose edit the code holds as it was
  // pressed (read off the text, so it holds after a Stop, a reload or a link: the code is
  // the original plus that chip's edits, or what pressing it last made). A second chip
  // replaces the first one's edit: the first is taken back out of the code (your other
  // edits stay) and the second applied; when the code no longer has what a chip edits,
  // it starts from the original and says so. Pressing the lit chip again undoes it. The
  // pressed chip's hint shows in the run line until the next edit or chip.
  const chipState = {}; // entryId -> { id, before, after } of the chip pressed last
  let chipHint = "";
  const presetOf = (rec, id) => (rec && (rec.presets || []).find((x) => x.id === id)) || null;
  function applyEdits(code, edits) {
    for (const ed of edits) {
      const at = code.indexOf(ed.old);
      if (at < 0) return null;
      code = code.slice(0, at) + ed.new + code.slice(at + ed.old.length);
    }
    return code;
  }
  // Take a chip's edits back out: each new text must be there exactly once.
  function unapplyEdits(code, edits) {
    for (const ed of [...edits].reverse()) {
      const at = ed.new ? code.indexOf(ed.new) : -1;
      if (at < 0 || code.indexOf(ed.new, at + 1) >= 0) return null;
      code = code.slice(0, at) + ed.old + code.slice(at + ed.new.length);
    }
    return code;
  }
  function litChip(rec = entryRec()) {
    const t = texts(), o = rec && state.originals[rec.id];
    if (!t || !o || !(rec.presets || []).length) return null;
    const c = chipState[rec.id];
    if (c && t.skill === c.after) return c.id;
    for (const p of rec.presets || []) if (t.skill === applyEdits(o.skill, p.edits)) return p.id;
    return null;
  }
  // The code without the chip it holds: where a pressed chip's edit starts from, and
  // whether that base is cleared (a chip's own edit is shipped text, so the result is
  // cleared exactly when its base is).
  function chipBase(rec) {
    const t = texts(), o = state.originals[rec.id];
    const lit = litChip(rec);
    const c = chipState[rec.id];
    if (lit && c && c.id === lit && t.skill === c.after) return { code: c.before, ok: isCleared("skill", c.before) };
    if (lit) return { code: o.skill, ok: true };
    const ok = isCleared("skill", t.skill); // taking a chip's edit out keeps the text's standing
    if (c) return { code: unapplyEdits(t.skill, (presetOf(rec, c.id) || { edits: [] }).edits) ?? t.skill, ok };
    return { code: t.skill, ok };
  }
  function applyPreset(presetId) {
    const rec = entryRec();
    const p = presetOf(rec, presetId);
    if (!p) return null;
    const t = texts(), o = state.originals[state.entry];
    const undo = litChip(rec) === p.id;
    const { code: base, ok: baseOk } = chipBase(rec);
    let code, from = "";
    if (undo) code = base;
    else {
      code = applyEdits(base, p.edits);
      if (code === null) { code = applyEdits(o.skill, p.edits) ?? o.skill; from = "From the original code: "; }
    }
    const changed = diffLines(t.skill, code);
    put("skill", code, from || baseOk ? "visitor" : "none");
    if (undo) delete chipState[state.entry];
    else chipState[state.entry] = { id: p.id, before: from ? o.skill : base, after: code };
    chipHint = undo ? "" : `${from}${p.hint || p.label}`;
    showFile("skill");
    editor.mark(undo ? [] : changed, "changed");
    if (changed.length) editor.reveal(changed[0]);
    updateDirty();
    emit("text", { entry: state.entry, file: "skill", value: code, source: "preset" });
    if (!state.live) restLine();
    syncHold();
    syncStale();
    return run({ script: "skill", keepMarks: true, reason: "preset" });
  }
  $("preset-list").addEventListener("click", needs((e) => {
    const b = e.target.closest(".preset");
    if (b) applyPreset(b.dataset.preset);
  }));

  $("reset").addEventListener("click", needs(() => {
    const o = state.originals[state.entry];
    if (!o) return;
    // A long draw of the code being reset is stopped (the worker restarts), and the
    // shipped code is drawn once Python is back, as opening the chart would.
    const halted = !!sched.inflight && sched.inflight.entry === state.entry && stopDraw("reset");
    state.texts[state.entry] = { ...o };
    for (const f of FILES) put(f, o[f], "shipped");
    chipHint = "";
    delete chipState[state.entry];
    if (!state.live) restLine();
    showFile(state.file);
    // Back to the first adaptable line, as when the chart was opened.
    const rec = entryRec();
    if (state.file === "skill" && rec && rec.adapt_line > 1) editor.top(rec.adapt_line);
    updateDirty();
    syncHold();
    syncStale();
    for (const f of ["skill", "before", "data"]) emit("text", { entry: state.entry, file: f, value: o[f], source: "reset" });
    keptEdits.delete(state.entry);
    if (state.live && !halted) run({ script: currentScript(), reason: "reset" });
  }));

  // An entry's shipped texts (loads them, like opening it would; no Python).
  async function originalsOf(id) {
    const rec = entryRec(id);
    if (!rec) return null;
    await loadTexts(rec);
    await ensureData(rec).catch(() => {});
    return { ...state.originals[rec.id] };
  }

  // ------------------------------------------------------------------ texts (API)
  const FILES = ["skill", "before", "data"];
  const currentScript = () => (state.file === "data" ? state.script : state.file);
  function getText(file) {
    const t = texts();
    if (!t) return file === state.file || (!bootDone && file === "skill") ? editor.value : null;
    return t[file];
  }
  // Lines (1-based) of b that differ from a, compared line by line.
  function diffLines(a, b) {
    const x = String(a || "").split("\n"), y = String(b || "").split("\n");
    const out = [];
    for (let k = 0; k < y.length; k++) if (x[k] !== y[k]) out.push(k + 1);
    return out;
  }
  function setText(file, value, opts = {}) {
    if (!FILES.includes(file)) throw new Error(`Playground.setText: unknown file ${file}`);
    const t = texts();
    const before = getText(file);
    const marks = opts.mark === true ? diffLines(before, value) : Array.isArray(opts.mark) ? opts.mark : null;
    // Where the text came from (see put): opts.origin, else a keystroke's or a scrub's
    // source makes it from the text it replaces; any other call clears nothing.
    const how = opts.origin || (opts.source === "edit" || opts.source === "scrub" ? "derived" : "none");
    put(file, value, how, opts.from);
    // Edits a reload brought back (share.js "session") wait for Run: the run line says so.
    if (opts.source === "session") keptEdits.add(state.entry);
    if (file === state.file || (!t && file === "skill")) {
      if (opts.preview) editor.preview(value, marks || []);
      else {
        editor.replace(value);
        if (marks) editor.mark(marks, "changed");
      }
    }
    if (t) updateDirty();
    edited();
    emit("text", { entry: state.entry, file, value, source: opts.source || "api" });
    syncHold();
    syncStale();
    if (opts.run) {
      const script = file === "data" ? state.script : file;
      return run({ script, reason: opts.reason || opts.source || "api", keepMarks: true, fast: !!opts.fast });
    }
    return Promise.resolve(null);
  }

  // ------------------------------------------------------------------ downloads
  function download(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const stem = () => (isPlate(entryRec()) ? state.entry : `${state.entry}-${state.script === "skill" ? "skill" : "plain"}`);
  $("dl-png").addEventListener("click", () => {
    const r = state.results[state.entry] && state.results[state.entry][state.script];
    if (r) download(`${stem()}.png`, r.blob);
  });
  $("dl-svg").addEventListener("click", async () => {
    $("dl-svg").disabled = true;
    try {
      const r = await callRender(state.script, ["svg"]);
      if (r.ok) download(`${stem()}.svg`, new Blob([r.files.svg], { type: "image/svg+xml" }));
      else runState(`SVG export failed: ${r.error.message}`);
    } catch (err) { if (err.held) holdForRun(); else runState(`SVG export failed: ${err.message}`); }
    $("dl-svg").disabled = !state.live;
  });
  $("dl-py").addEventListener("click", needs(() => {
    const t = texts();
    if (!t) return;
    // A plate is a standalone script already: it downloads as it is.
    if (isPlate(entryRec())) { download(`${state.entry}.py`, new Blob([t.skill], { type: "text/x-python" })); return; }
    // The page injects plt, sns, np, pd and Path; a standalone script needs the imports.
    const head = "# /// script\n# requires-python = \">=3.11\"\n# dependencies = [\"matplotlib\", \"seaborn\", \"numpy\", \"pandas\"]\n# ///\n" +
      `# From the matplotlib skill's live playground. Run it next to ${entryRec().data_as}: uv run chart.py\n` +
      "from pathlib import Path\n\nimport matplotlib.pyplot as plt\nimport numpy as np\nimport pandas as pd\nimport seaborn as sns\n\n";
    const tail = "\n\nplt.gcf().savefig(\"chart.png\", dpi=150, bbox_inches=\"tight\")\n";
    download(`${stem()}.py`, new Blob([head + t[state.script].replace(/\s+$/, "") + tail], { type: "text/x-python" }));
  }));
  $("dl-data").addEventListener("click", needs(async () => {
    const t = texts();
    const rec = entryRec();
    if (!t || !rec) return;
    if (!rec.data) return;
    if (dataIsText(rec) && t.data != null) { download(dataName(rec), new Blob([t.data], { type: "text/csv" })); return; }
    try {
      const r = await fetch(rec.data);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      download(dataName(rec), await r.blob());
    } catch (err) { runState(`Download failed: ${err.message}`); }
  }));

  // ------------------------------------------------------------------ loader
  const loader = $("loader");
  let tStart = 0;
  let ticker = null;

  function showLoader(label) {
    loader.hidden = false;
    $("loader-bar").value = 0;
    $("loader-label").textContent = label || "Loading Python";
    tStart = performance.now();
    clearInterval(ticker);
    ticker = setInterval(() => { $("loader-time").textContent = `${((performance.now() - tStart) / 1000).toFixed(0)} s`; }, 250);
  }
  // While Python loads the run line names the stage and the megabytes in so far, from
  // the worker's own resource timings (sizes of the files it has fetched, "bytes"
  // messages): "Loading Python · numpy, pandas and matplotlib · 17 of 28 MB". The total is
  // PY_MB (below), or what came in when that was more. A Stop's restart (stopDraw) loads
  // quietly: its run line says "Stopping…" until "Stopped.".
  const STAGE_WORDS = { runtime: "the Python runtime", packages: "numpy, pandas and matplotlib", seaborn: "seaborn", code: "the skill's checker", fonts: "fonts and imports" };
  const load = { key: "", bytes: 0 };
  const MB = 1e6;
  function loadLine() {
    if (stopping) return;
    const parts = ["Loading Python"];
    if (STAGE_WORDS[load.key]) parts.push(STAGE_WORDS[load.key]);
    if (load.bytes > 0) {
      const total = Math.max(PY_MB, Math.ceil(load.bytes / MB));
      parts.push(`${Math.min(total, Math.round(load.bytes / MB))} of ${total} MB`);
    }
    runState(parts.join(" · "), "loading");
  }
  function progress(msg) {
    emit("progress", { key: msg.key, label: msg.label, state: msg.state, step: STAGES.indexOf(msg.key) + (msg.state === "done" ? 1 : 0), steps: STAGES.length, ms: msg.ms });
    if (msg.state === "start") {
      if (!stopping) setStatus(`Loading: ${msg.label}`);
      load.key = msg.key;
      if (!stopping) loadLine();
    } else {
      $("loader-bar").value = STAGES.indexOf(msg.key) + 1;
    }
  }
  function loadBytes(msg) {
    load.bytes = Math.max(load.bytes, Number(msg.bytes) || 0);
    emit("progress", { key: "bytes", state: "bytes", bytes: load.bytes, total: Math.max(PY_MB, Math.ceil(load.bytes / MB)) * MB, step: STAGES.indexOf(load.key), steps: STAGES.length });
    if (!stopping && $("run-state").dataset.state === "loading") loadLine();
  }
  function hideLoader() { clearInterval(ticker); loader.hidden = true; }

  // A start that fails (the CDN blocked, offline, a timeout) says so in plain words where
  // the eye is, in the run line and on the chart panel; the browser's own message stays in
  // #failed under the row, for whoever wants it.
  // Offline, WebKit does not route Pyodide's import() of pyodide.asm.mjs (from the blob:
  // worker) through the service worker, so Python cannot start there without a network
  // (Chromium and Firefox start it from the cache): said as such.
  const FAIL_LINE = "Python could not load (network or blocker). Run tries again.";
  const OFFLINE_LINE = "Offline: in this browser Python needs a connection to start.";
  function fail(reason) {
    hideLoader();
    const p = $("failed");
    p.hidden = false;
    p.textContent = `Details: ${reason}`;
    const line = !navigator.onLine && /import|module|asm\.mjs/i.test(String(reason)) ? OFFLINE_LINE : FAIL_LINE;
    setStatus(line);
    runState(line, "failed");
    if (!errorOn) { $("out-msg").textContent = line; $("out-msg").hidden = false; }
  }

  // ------------------------------------------------------------------ worker
  let worker = null;
  let info = null;
  let nextId = 1;
  const pending = new Map();

  async function makeWorker() {
    // A blob: worker inherits this page's Content-Security-Policy, so the CSP's
    // connect-src also binds the worker that does all the network fetching.
    const src = await (await fetch("worker.js")).text();
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    return w;
  }

  function rejectAll(err) {
    for (const p of pending.values()) p.reject(err);
    pending.clear();
  }

  // The skill's fonts go into Python's file system at the start, fetched while Pyodide
  // loads (the plates register them from /repo/skills/matplotlib/fonts themselves).
  const initMessage = () => ({
    type: "init", base: BASE, pyodide_cdn: config.pyodide_cdn, seaborn: manifest.seaborn_bundle.path,
    fonts: ((manifest.plates && manifest.plates.fonts && manifest.plates.fonts.files) || []).filter((f) => /\.ttf$/i.test(f.repo_path)),
  });
  async function startWorker() {
    Object.assign(load, { key: "", bytes: 0 });
    const w = await makeWorker();
    let readyResolve, readyReject;
    const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") progress(m);
      else if (m.type === "bytes") loadBytes(m);
      else if (m.type === "ready") readyResolve(m);
      else if (m.type === "error" && m.stage === "init") readyReject(new Error(m.message));
      else if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        m.type === "error" ? p.reject(new Error(m.message)) : p.resolve(m);
      }
    };
    w.onerror = (e) => { const err = new Error(e.message || "worker error"); readyReject(err); rejectAll(err); };
    w.postMessage(initMessage());
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timed out starting Python")), START_TIMEOUT_MS));
    try {
      const m = await Promise.race([ready, timeout]);
      worker = w;
      return m;
    } catch (err) { w.terminate(); throw err; }
  }

  // Each call has a watchdog: Python in a worker cannot be interrupted without
  // cross-origin isolation (which GitHub Pages can't serve), so a runaway script
  // is stopped by terminating the worker and starting a fresh one from the cache.
  function call(msg, timeoutMs) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = timeoutMs ? setTimeout(() => {
        if (!pending.has(id)) return;
        pending.delete(id);
        const err = new Error("timeout"); err.timeout = true;
        reject(err);
      }, timeoutMs) : null;
      pending.set(id, {
        resolve: (m) => { clearTimeout(timer); resolve(m); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      worker.postMessage({ ...msg, id });
    });
  }

  // cancelled: the restart stops a draw the visitor no longer wants (stopDraw); the run
  // it ends resolves { cancelled: true } and shows no error.
  // One restart at a time: a second request while one runs (a watchdog firing during a
  // Stop's restart) joins it, so no worker is started twice and left running unowned.
  let restartRun = null;
  function restartPython(cancelled = false) {
    if (!restartRun) restartRun = restartOnce(cancelled).finally(() => { restartRun = null; });
    return restartRun;
  }
  async function restartOnce(cancelled) {
    if (worker) worker.terminate();
    worker = null;
    loaded.clear();
    const err = new Error("Python restarted");
    if (cancelled) err.cancelled = true;
    rejectAll(err);
    state.live = false;
    setStatus("Restarting Python…");
    showLoader("Restarting Python");
    try { info = await startWorker(); } catch (err) { fail(err.message); livePromise = null; return false; }
    hideLoader();
    state.live = true;
    setStatus("Live ✓");
    return true;
  }

  const loaded = new Set(); // packages loaded in the current worker (a restart forgets)
  async function ensureNeeds(rec) {
    const want = (rec.needs || []).filter((p) => !loaded.has(p));
    if (!want.length) return;
    drawPhase(`Loading ${want.join(", ")}`, true);
    await call({ type: "load", packages: want }, LOAD_TIMEOUT_MS);
    for (const p of want) loaded.add(p);
    drawPhase(`Running ${skillName(rec)}`, true);
  }
  async function callRender(script, formats, check = true) {
    const rec = entryRec();
    // The one gate every draw passes (run, the svg download, a proof's redraw): first on
    // the bench, then on the exact strings of the message, in the tick it is posted.
    const held = () => { const err = new Error("held: code from a link waits for Run"); err.held = true; return err; };
    // The texts it posts, as runKey writes them: what the picture will be of (a plate's
    // data text may have loaded since the run began).
    const post = (msg, ms) => {
      if (!isCleared(msg.variant === "before" ? "before" : "skill", msg.code) || !isCleared("data", msg.data_text)) throw held();
      const key = `${msg.code}\u0000${state.texts[rec.id].data}`;
      return call(msg, ms).then((r) => Object.assign(r, { key }));
    };
    if (isUntrusted(rec.id)) throw held();
    // An entry just opened may still be loading its texts (selectEntry sets the open
    // entry first): a run that starts then (the live start, your data's move) waits.
    if (!state.texts[rec.id]) await loadTexts(rec);
    const t = state.texts[rec.id];
    if (isPlate(rec)) {
      await ensureNeeds(rec);
      if (dataIsText(rec) && t.data == null) await ensureData(rec);
      return post({
        type: "render", kind: "plate", entry: rec.id, variant: "skill", code: t.skill,
        run_path: rec.run_path, files: rec.data_files,
        data_as: rec.data_as, data_text: dataIsText(rec) ? t.data : null,
        formats: formats || ["png"], check,
      }, watchdog(rec));
    }
    const data = isNpz(rec) ? { data: rec.data } : { data_text: t.data };
    return post({
      type: "render", entry: rec.id, variant: script, code: t[script], ...data,
      data_as: rec.data_as, formats: formats || ["png"], check,
    }, watchdog(rec));
  }

  // ------------------------------------------------------------------ live typing
  // Once Python is live, the chart redraws LIVE_DELAY_MS after the last keystroke. A run
  // caused by typing or scrubbing ("type", "scrub") is quiet when it fails: the last good
  // chart stays, the run state shows "…", and the error (message and marked line) shows
  // only after ERROR_IDLE_MS without an edit, or at once on Run.
  const LIVE_DELAY_MS = 350;
  const LIVE_PAUSE_MS = 1200; // a "pause" plate redraws after this long without a key
  const ERROR_IDLE_MS = 1200;
  const QUIET = new Set(["type", "scrub"]);
  let liveTimer = null;
  let lastEditAt = 0;
  let pendingError = null; // { timer, script, error, stdout }
  const lastRunKey = {};   // "entry/script" -> the texts the last run started with
  const lastDrawn = {};    // "entry/script" -> the texts of the chart on view (a finished draw)
  function edited() {
    lastEditAt = performance.now();
    armPendingError();
    if (chipHint) { chipHint = ""; const st = $("run-state").dataset.state; if (/^(ok|ready|idle)$/.test(st)) restLine(); }
  }
  function scheduleLive() {
    clearTimeout(liveTimer);
    if ($("code").readOnly) return;
    const p = policy(entryRec());
    if (p === "run") { $("run").classList.add("nudge"); return; }
    const pause = p === "pause";
    liveTimer = setTimeout(() => { liveTimer = null; run({ reason: "type", keepMarks: true, fast: pause }); syncStale(); }, pause ? LIVE_PAUSE_MS : LIVE_DELAY_MS);
  }
  const runKey = (script) => {
    const t = texts();
    return t ? `${t[script]}\u0000${t.data}` : "";
  };
  function clearPendingError() {
    if (!pendingError) return;
    clearTimeout(pendingError.timer);
    pendingError = null;
  }
  function holdError(script, error, stdout) {
    clearPendingError();
    pendingError = { script, error, stdout, timer: null };
    runState("…", "pending");
    armPendingError();
  }
  function armPendingError() {
    if (!pendingError) return;
    clearTimeout(pendingError.timer);
    const wait = Math.max(0, lastEditAt + ERROR_IDLE_MS - performance.now());
    pendingError.timer = setTimeout(() => {
      const p = pendingError;
      pendingError = null;
      if (!p || p.script !== state.script) return; // the view moved on
      if (!sched.inflight && !sched.queue.length && !liveTimer) showError(p.script, p.error, p.stdout);
      else { pendingError = p; armPendingError(); }
    }, Math.max(wait, 100));
  }

  // ------------------------------------------------------------------ run
  // Latest wins: one render is in flight at a time. A request waits in a queue that holds
  // at most one request per (entry, script); a newer one replaces it, and the replaced one
  // resolves { superseded: true } without running. A queued request whose entry is no
  // longer open is dropped when its turn comes. Each run reads the texts when it starts,
  // so it always draws the newest code.
  const sched = { inflight: null, queue: [] };
  const LOUD = new Set(["run", "api", "preset", "reset", "entry", "live", "run-start"]);
  // What may draw a "run" plate: a press of Run, a preset, and the live start that a Run
  // asked for. Everything else (typing, scrubbing, Reset, opening, a link) waits for Run.
  const DRAWS_RUN_PLATE = new Set(["run", "preset", "run-start"]);
  let runAsked = null; // the entry a Run or preset asked to draw while Python loaded
  // Code from a link waits for Run: the lamp border on Run and one line in the run line.
  function holdForRun() {
    $("run").classList.add("nudge");
    if (!sched.inflight) runState(LINK_HELD, "held");
  }
  const LINK_HELD = "Code from a link: Run draws it.";
  function run(opts = {}) {
    const reason = opts.reason || "run";
    if (!state.live) {
      if (reason === "run" || reason === "preset") runAsked = state.entry;
      ensureLive(reason);
      return Promise.resolve({ notLive: true });
    }
    if (isUntrusted()) { holdForRun(); return Promise.resolve({ held: true }); }
    if (policy(entryRec()) === "run" && !DRAWS_RUN_PLATE.has(reason)) {
      $("run").classList.add("nudge");
      return Promise.resolve({ held: true });
    }
    if (reason === "run" || reason === "run-start") $("run").classList.remove("nudge");
    const script = opts.script || currentScript();
    if (!QUIET.has(reason)) { clearTimeout(liveTimer); liveTimer = null; }
    // Typing that ends where the last run started (an undo, a scrub's commit) needs no run.
    if (reason === "type" && lastRunKey[`${state.entry}/${script}`] === runKey(script)) {
      return Promise.resolve({ superseded: true });
    }
    return new Promise((resolve) => {
      const item = { opts: { ...opts, script, reason }, entry: state.entry, resolve };
      sched.queue = sched.queue.filter((q) => {
        if (q.entry !== item.entry || q.opts.script !== script) return true;
        // Keep the stronger flags of the request it replaces (a press of Run stays loud;
        // a checked run stays checked: a scrub's last run, queued behind a slow frame,
        // must not become the fast draw a "pause" plate's typing timer asks for).
        if (!q.opts.quiet && LOUD.has(q.opts.reason) && !LOUD.has(reason)) item.opts.reason = q.opts.reason;
        if (!q.opts.fast) item.opts.fast = false;
        q.resolve({ superseded: true });
        return false;
      });
      sched.queue.push(item);
      pump();
    });
  }
  async function pump() {
    if (sched.inflight) return;
    const item = sched.queue.shift();
    if (!item) return;
    if (item.entry !== state.entry || !state.live) { item.resolve({ dropped: true }); pump(); return; }
    sched.inflight = item;
    item.t0 = performance.now();
    let res;
    try { res = await runOnce(item.opts); } catch (err) { res = { ok: false, error: { message: String(err && err.message || err) } }; }
    sched.inflight = null;
    item.resolve(res || { dropped: true });
    pump();
    if (!sched.inflight) syncStale();
  }
  // A newer request for the same entry and script is waiting.
  const newerQueued = (entry, script) => sched.queue.some((q) => q.entry === entry && q.opts.script === script);

  async function runOnce(opts) {
    const script = opts.script;
    const entry = state.entry;
    const loud = LOUD.has(opts.reason) && !opts.quiet;
    const quiet = QUIET.has(opts.reason);
    // fast: no checker (a scrub's frames); the badge keeps the last checked counts until
    // the run that ends the scrub. Only a checked run counts as "this text was drawn".
    const fast = !!opts.fast;
    if (!fast) lastRunKey[`${entry}/${script}`] = runKey(script);
    const drawnKey = runKey(script);
    $("out").classList.toggle("running", loud);
    // A quiet run of a script not on view (plain.py drawn beside skill.py) leaves the run
    // line alone: its outcome is not what the line is about.
    const offView = !!opts.quiet && script !== state.script;
    if (loud) runState(`Running ${fileName(script)}…`, "running");
    else if (!pendingError && !offView) runState("", "running");
    const item = sched.inflight;
    if (!offView) watchDraw(item, `Running ${fileName(script)}`);
    let r;
    try {
      r = await callRender(script, null, !fast);
    } catch (err) {
      unwatchDraw(item);
      $("out").classList.remove("running");
      if (err.cancelled) return { ok: false, cancelled: true }; // stopDraw: no error to show
      if (err.held) { holdForRun(); return { held: true }; }
      const error = err.timeout
        ? { message: `Stopped: ${fileName(script)} ran for more than ${Math.round(watchdog(entryRec(entry)) / 1000)} s.`, traceback: "Python was restarted. An endless loop is the usual cause.", line: null }
        : !navigator.onLine
          // Offline, a chart never drawn here has no data or picture in the cache: the
          // service worker keeps a plate's files once it was opened online.
          ? { message: "Offline: this chart's files are not on this device yet. Open it once while online.", traceback: "", line: null }
          : { message: `The worker failed: ${err.message}`, traceback: "", line: null };
      // The view moved on to another chart: this one's error is not about what is shown.
      const onView = entry === state.entry;
      if (onView) showError(script, error);
      emit("error", { entry, script, reason: opts.reason, quiet: !onView, error });
      if (err.timeout) {
        // What waited behind a runaway script would most likely run away too: drop it.
        for (const q of sched.queue.splice(0)) q.resolve({ dropped: true });
        clearTimeout(liveTimer); liveTimer = null;
        if (await restartPython()) {
          if (state.entry === entry) runState("Python restarted.", "restarted");
          else if (policy(entryRec()) !== "run") drawEntry(state.entry); // draw the chart now open
          else restLine();
        }
      }
      return { ok: false, error };
    }
    unwatchDraw(item);
    $("out").classList.remove("running");
    if (entry !== state.entry) { // another entry owns the view
      if (!sched.queue.length && $("run-state").dataset.state === "running") runState("", "ready");
      return { dropped: true };
    }

    const rec = entryRec();
    if (!r.ok) {
      if (newerQueued(entry, script)) return { superseded: true, ok: false, error: r.error };
      if (quiet && script === state.script) holdError(script, r.error, r.stdout);
      else if (!opts.quiet || script === state.script) { clearPendingError(); showError(script, r.error, r.stdout); }
      emit("error", { entry, script, reason: opts.reason, quiet, error: r.error });
      return { ok: false, error: r.error };
    }
    if (pendingError && pendingError.script === script) clearPendingError();
    keptEdits.delete(entry);
    lastDrawn[`${entry}/${script}`] = r.key || drawnKey;
    const blob = new Blob([r.files.png], { type: "image/png" });
    const url = URL.createObjectURL(blob);
    blobUrls.add(url);
    const store = state.results[entry] || (state.results[entry] = {});
    const old = store[script];
    const py = info.versions.python;
    const checked = r.counts != null;
    const counts = checked ? r.counts : (old ? old.counts : entryRec().variants[script].counts);
    const issues = checked ? r.issues : (old ? old.issues : entryRec().variants[script].issues);
    store[script] = {
      url, blob, size_px: r.size_px, counts, issues, alt: r.alt, ms: r.ms,
      timing: `Drawn in your browser by CPython ${py} in WebAssembly (Pyodide ${info.pyodide}, matplotlib ${info.versions.matplotlib}): ` +
        `${r.ms} ms to run, ${r.inspect_ms} ms to check.` + (r.nfigs > 1 ? ` The script made ${r.nfigs} figures; this is the last one.` : ""),
    };
    if (old) setTimeout(() => { if (blobUrls.has(old.url)) { URL.revokeObjectURL(old.url); blobUrls.delete(old.url); } }, 2000);
    if (!opts.quiet || script === state.script) {
      const swapped = showOutput(script);
      if (!opts.keepMarks) editor.mark([], "");
      await swapped; // the new picture is in #out-img before the result is announced
    }
    const out = $("stdout-box");
    out.hidden = !r.stdout;
    $("stdout").textContent = r.stdout || "";
    if (!offView) runState("", "ok");
    // The live region says the error is gone once a draw lands after one (a quiet,
    // typed fix included), not only after a loud run.
    if ((!opts.quiet && loud) || (!offView && /^Error in /.test(status.textContent))) setStatus(`${fileName(script)} ran. Checker: ${countsText(counts)}.`);
    if (rec && checked) window.__demo.last = { entry, script, counts, size_px: r.size_px };
    const result = { entry, script, reason: opts.reason, checked, counts, issues, size_px: r.size_px, ms: r.ms, url };
    emit("result", result);
    return { ok: true, result };
  }

  // The error in one line, where the eye is: in the run line under the editor and on the
  // chart panel (#out-msg). A plate that asserts its own claim ("the title is no longer
  // true") is the skill checking itself, so that reads as a check, not as a crash.
  function errorLine(script, err) {
    const at = err.line ? ` (line ${err.line})` : "";
    if (isPlate(entryRec()) && err.type === "AssertionError") {
      const what = String(err.message || "").replace(/^AssertionError:?\s*/, "") || "a claim no longer holds";
      return `The plate checks its claims: ${what}${at}.`;
    }
    return `${err.message}${at}`;
  }
  function showError(script, err, stdout) {
    showOutput(script);
    errorOn = true;
    // The timing ("live · n ms") is the last good chart's: not beside a traceback.
    $("timing").classList.add("on-error");
    $("out").classList.remove("behind");
    $("timing").classList.remove("behind");
    // Keep the last good chart, dimmed, and put the error on it and under the code.
    $("out").classList.add("stale");
    const line = errorLine(script, err);
    // The panel names it shorter, without the line number (the run line and the editor's
    // marked line carry it): a plate's own check as "Claim check: the title is no longer
    // true.", anything else as its message.
    const claim = /^The plate checks its claims: (.*?)( \(line \d+\))?\.$/.exec(line);
    $("out-msg").textContent = claim ? `Claim check: ${claim[1]}.` : line.replace(/ \(line \d+\)(\.?)$/, "$1");
    $("out-msg").hidden = false;
    // No badge beside an error: its counts are the last good chart's.
    const badge = $("check-count");
    badge.textContent = "";
    badge.classList.remove("clean", "dirty", "warned", "noted");
    $("issues").hidden = true;
    $("run-error").hidden = false;
    $("err-head").textContent = err.line ? `${err.message} (line ${err.line} of ${fileName(script)})` : err.message;
    $("err-tb").textContent = err.traceback || "";
    $("err-tb").hidden = !err.traceback;
    // A traceback taller than its box scrolls: then it takes focus, so a keyboard reaches it.
    requestAnimationFrame(() => {
      const tb = $("err-tb");
      if (tb.scrollHeight > tb.clientHeight + 1) tb.tabIndex = 0; else tb.removeAttribute("tabindex");
    });
    if (stdout) { $("stdout-box").hidden = false; $("stdout").textContent = stdout; }
    runState(line, "error");
    setStatus(`Error in ${fileName(script)}: ${err.message}`);
    if (err.line && state.file === script) { editor.mark([err.line], "err"); editor.reveal(err.line); }
    window.__demo.lastError = { script, ...err };
  }

  // ------------------------------------------------------------------ a draw that takes long
  // After DRAW_SLOW_MS of any draw on view (a "run" plate's at once) the run line counts
  // its seconds ("Running climate-poster.py… 4 s", "Loading scipy… 3 s" while a package
  // a plate needs loads, then "Running …" for the draw itself) and Run becomes Stop: its
  // label "■ 4 s", its name "Stop, ■ 4 s" (.run-sr, visually hidden). The loader in Run
  // (share.js, "▶ 7 s" while Python loads) is left alone.
  const DRAW_SLOW_MS = 2000;
  const watch = { item: null, ticker: null, label: "", t0: 0, phaseT0: 0, shown: false, saved: null };
  function drawPhase(label, reset) {
    if (!watch.item) return;
    watch.label = label;
    if (reset) watch.phaseT0 = performance.now();
    tickDraw();
  }
  function watchDraw(item, label) {
    unwatchDraw(watch.item);
    if (!item) return;
    Object.assign(watch, { item, label, t0: performance.now(), phaseT0: performance.now(), shown: false });
    watch.ticker = setInterval(tickDraw, 250);
    tickDraw();
  }
  function tickDraw() {
    const item = watch.item;
    if (!item || sched.inflight !== item) { unwatchDraw(item); return; }
    const now = performance.now();
    const slow = longDraw(item) || now - watch.t0 >= DRAW_SLOW_MS;
    if (!slow) return;
    const btn = $("run"), label = btn.querySelector(".run-label"), sr = btn.querySelector(".run-sr");
    if (!watch.shown) {
      watch.shown = true;
      section.classList.add("stoppable");
      btn.classList.add("drawing"); // atlas.css: the label in sentence case, no time estimate
      if (label) watch.saved = label.textContent;
    }
    if (item.entry === state.entry && !pendingError) runState(`${watch.label}… ${Math.floor((now - watch.phaseT0) / 1000)} s`, "running");
    if (btn.classList.contains("loading")) return; // Python itself is loading: share.js counts
    if (label) label.textContent = `■ ${Math.floor((now - watch.t0) / 1000)} s`;
    if (sr && sr.textContent !== "Stop, ") sr.textContent = "Stop, ";
  }
  function unwatchDraw(item) {
    if (!watch.item || (item && watch.item !== item)) return;
    clearInterval(watch.ticker);
    const btn = $("run"), label = btn.querySelector(".run-label"), sr = btn.querySelector(".run-sr");
    if (watch.shown && !btn.classList.contains("loading")) {
      if (label && /^■ \d+ s$/.test(label.textContent)) label.textContent = watch.saved || "▶ Run";
      if (sr && sr.textContent === "Stop, ") sr.textContent = "";
    }
    section.classList.remove("stoppable");
    btn.classList.remove("drawing");
    Object.assign(watch, { item: null, ticker: null, shown: false, saved: null });
  }

  // ------------------------------------------------------------------ stop a long draw
  // Python in a worker cannot be interrupted, so a long draw (a "run" plate: 7 to 35 s)
  // that the visitor leaves (opens another chart) or stops (Run reads "■ 12 s" while it
  // draws, and a press stops it) ends by terminating the worker and starting a fresh one,
  // whose files come from the HTTP and service-worker caches. What was queued is dropped;
  // the old worker can post nothing more, so no stale result lands. The fresh worker
  // keeps no figure, so a proof draws the chart again first (as after any restart). When
  // it is up, the open chart is drawn as opening it would (a "run" plate only if a Run or
  // preset was pressed meanwhile); a Stop leaves the chart as it was ("stopped").
  let restarting = null;
  let stopping = false; // a Stop's restart is under way: the run line says "Stopping…"
  const longDraw = (item) => !!item && policy(entryRec(item.entry)) === "run";
  const stoppable = () => !restarting && !!sched.inflight
    && (longDraw(sched.inflight) || performance.now() - sched.inflight.t0 >= DRAW_SLOW_MS);
  function stopDraw(why) {
    const item = sched.inflight;
    if (!stoppable()) return false;
    for (const q of sched.queue.splice(0)) q.resolve({ dropped: true });
    clearTimeout(liveTimer); liveTimer = null;
    clearPendingError();
    stopping = true;
    runState("Stopping…");
    restarting = restartPython(true).then(async (ok) => {
      restarting = null;
      stopping = false;
      if (!ok) return;
      const entry = state.entry, rec = entryRec();
      const asked = runAsked === entry;
      runAsked = null;
      if (asked) { await run({ reason: "run" }); return; }
      if (why === "stop" && entry === item.entry) {
        // The chart on view is not the code's any more (a chip's edit, a typed change):
        // dimmed with a blank badge (syncStale) until the next draw lands.
        syncStale();
        runState("Stopped.", "stopped"); setStatus("Stopped."); return;
      }
      if (policy(rec) !== "run") await drawEntry(entry);
      else runState("", "ready");
    });
    return true;
  }
  // A press in the first STOP_GRACE_MS of a draw is the second click of a double click,
  // not a Stop (which would cost a restart): it does nothing.
  const STOP_GRACE_MS = 600;
  $("run").addEventListener("click", () => {
    if (stoppable() && sched.inflight.entry === state.entry) {
      if (performance.now() - sched.inflight.t0 >= STOP_GRACE_MS) stopDraw("stop");
      return;
    }
    approveBench();
    run({ reason: "run" });
  });

  // The run line at rest: empty once Python is live; before, what loads Python and its
  // size on the wire: PY_MB, measured Dec 23, 2026 in Chromium with a cold cache from
  // Run to live on the first plate: 23.2 MB from jsDelivr (Pyodide, numpy, pandas,
  // matplotlib, Pillow, fonttools) plus 5.0 MB of the page's own (the skill's fonts
  // 3.4 MB, seaborn 1.1 MB), uncompressed by the local server; a plate that needs scipy
  // adds more (the review measured 37 MB with scipy; not measured apart here). On desktop the pointer resting on the code (or focus in it) loads
  // Python too (share.js intent), so the line says so there.
  const PY_MB = 28;
  const KEPT = "Your edits are kept: Run draws them.";
  function restLine() {
    if (state.live) runState("", "ready");
    else if (keptEdits.has(state.entry) && $("out").classList.contains("behind")) runState(KEPT, "idle");
    else runState(onDemandEdit ? `Pointing at the code loads Python · ${PY_MB} MB` : `Run loads Python · ${PY_MB} MB`, "idle");
  }

  // ------------------------------------------------------------------ start Python
  window.__demo = { results: {} };
  let livePromise = null;
  let onDemandEdit = false;

  // Start Python once, whoever asks first (the observer, Start, Run).
  function ensureLive(reason) {
    if (!livePromise) {
      document.documentElement.dataset.pyStart = reason || "unknown";
      livePromise = boot().then((ok) => {
        if (ok) return goLive();
        livePromise = null; booted = null; // a failed load of the page data: try again next time
        return undefined;
      });
    }
    return livePromise;
  }

  async function goLive() {
    showLoader();
    $("failed").hidden = true;
    if (!errorOn) $("out-msg").hidden = true;
    try { info = await startWorker(); } catch (err) {
      fail(String(err.message || err));
      livePromise = null; // the next Run (or edit) tries again
      return;
    }
    hideLoader();
    state.live = true;
    setStatus("Live ✓");
    $("live-chip").hidden = false;
    document.documentElement.dataset.ready = "1";
    $("run").disabled = false;
    // Draw the open entry live: the skill script, then plain matplotlib for the side-by-side.
    const entry = state.entry;
    const keep = state.file;
    // A "run" plate is drawn at the start only when a Run (or a preset) asked for it
    // there: the one that started Python, or one pressed while Python loaded.
    const asked = runAsked === entry;
    runAsked = null;
    await run({ script: "skill", quiet: keep !== "skill", keepMarks: true, reason: asked && policy(entryRec()) === "run" ? "run-start" : "live" });
    if (state.entry === entry && beforeShown(entry)) await run({ script: "before", quiet: true, reason: "live" });
    // Ready, unless the first draw failed: its error stays named.
    if (!/^(error|pending|restarted|held)$/.test($("run-state").dataset.state || "")) runState("", "ready");
    setStatus("Live ✓"); // after the first draws, which announce their own results
    const res = state.results[entry] || {}; // the entry the live start drew
    window.__demo = Object.assign(window.__demo, {
      results: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { counts: v.counts, size_px: v.size_px }])),
      versions: info.versions, pyodide: info.pyodide,
      probe: (url) => call({ type: "probe", url }),
      // R7 probe (browser gate): how fast does a fresh worker start from the HTTP cache?
      restartProbe: async () => {
        const t0 = performance.now();
        const w = await makeWorker();
        await new Promise((res2, rej) => {
          w.onmessage = (e) => { if (e.data.type === "ready") res2(); else if (e.data.type === "error") rej(new Error(e.data.message)); };
          w.postMessage(initMessage());
        });
        w.terminate();
        return Math.round(performance.now() - t0);
      },
    });
    document.documentElement.dataset.live = "1";
    emit("live", { versions: info.versions, pyodide: info.pyodide });
  }

  // ------------------------------------------------------------------ boot
  // The manifest (and the open entry's files) load only when the playground is wanted:
  // Python starting, or a control that needs them. Until then the markup is the build's,
  // so the manifest never holds up the first paint.
  function boot() {
    if (!booted) booted = bootOnce();
    return booted;
  }
  async function bootOnce() {
    try {
      manifest = await (await fetch("manifest.json")).json();
      if (!entryRec()) state.entry = playable()[0].id;
      await loadTexts(entryRec());
    } catch (err) { fail(`could not load the page data: ${err.message}`); return false; }
    const rec = entryRec();
    entryChrome(rec);
    fillPicker(rec.id);
    // Keep any typing that happened before the shipped text arrived.
    // Cleared only when it was typed on the shipped code; a text the browser restored into
    // the textarea on reload is of unknown origin.
    if ($("code").value !== state.texts[rec.id].skill) put("skill", $("code").value, startedShipped && typedBeforeBoot ? "visitor" : "none");
    updateDirty();
    bootDone = true;
    syncHold();
    emit("entry", { id: rec.id, rec, first: true }); // the chart the page opened on
    return true;
  }

  // ------------------------------------------------------------------ proof sheet
  // The worker keeps the figure of each successful draw (the open entry's only); a proof
  // reads the one on view. A chart shown from an earlier visit, or from before a Python
  // restart, is drawn again first (as Run would), then proofed.
  // The picture on view is a live draw of the code on view.
  const drawnNow = () => {
    const e = state.entry, s = state.script, t = texts();
    return !!(state.live && t && state.results[e] && state.results[e][s] && !errorOn
      && lastDrawn[`${e}/${s}`] === textsKey(t, s));
  };
  // What a press of proof does first when the picture is not a live draw of the code on
  // view: start Python as Run would (a "run" plate is drawn at the live start), then draw
  // the code, unless the bench is held (a link's text waits for Run; the run line says
  // so). Resolves { ok } once the picture is the code's; else { ok: false, held | error }
  // (a failed draw or start shows its error where Run's would).
  async function prepareProof() {
    const entry = state.entry, script = state.script;
    if (drawnNow()) return { ok: true };
    if (bootDone && benchHeld()) { holdForRun(); return { ok: false, held: true } };
    if (!state.live) {
      runAsked = entry;
      await ensureLive("proof");
      if (!state.live) return { ok: false, error: { message: "Python could not start." } };
    }
    if (state.entry !== entry || state.script !== script) return { ok: false, error: { message: "Another chart is open." } };
    if (drawnNow()) return { ok: true };
    const r = await run({ script, reason: "run" });
    if (r.held) return { ok: false, held: true };
    return drawnNow() ? { ok: true } : { ok: false, error: r.error || { message: "The chart was not drawn." } };
  }
  async function proofSheet() {
    const entry = state.entry, script = state.script, rec = entryRec();
    const shown = () => state.live && state.results[entry] && state.results[entry][script];
    if (!drawnNow()) {
      const r = await prepareProof();
      if (!r.ok) return { ok: false, error: r.error || { message: LINK_HELD } };
    }
    const ask = () => call({ type: "proof", key: `${entry}/${isPlate(rec) ? "skill" : script}` }, watchdog(rec) + 60000);
    let res = await ask();
    if (!res.ok && res.error && res.error.type === "NoFigure") {
      const r = await run({ script, reason: "run" });
      if (!r.ok) return { ok: false, error: r.error || { message: "The chart was not drawn again." } };
      res = await ask();
    }
    const live = shown() || {};
    return { ...res, name: isPlate(rec) ? entry : `${entry}-${script === "skill" ? "skill" : "plain"}`, issues: live.issues, counts: live.counts };
  }

  // ------------------------------------------------------------------ public API
  // Documented at the top of this file.
  window.Playground = Object.freeze({
    entry: () => entryRec() || { id: state.entry },
    manifest: () => manifest,
    ready: () => boot(),
    text: (file) => getText(file),
    setText: (file, value, opts) => setText(file, value, opts),
    file: () => state.file,
    showFile: (file) => boot().then((ok) => { if (ok) showFile(file); return ok; }),
    selectEntry: (id, opts) => boot().then((ok) => (ok ? selectEntry(id, opts || {}) : false)),
    originals: (id) => boot().then((ok) => (ok ? originalsOf(id || state.entry) : null)),
    eager: () => onDemandEdit,
    run: (opts = {}) => run(opts),
    ensureLive: (reason) => ensureLive(reason || "api"),
    proof: () => proofSheet(),
    prepareProof: () => boot().then((ok) => (ok ? prepareProof() : { ok: false, error: { message: "The page data did not load." } })),
    drawn: () => drawnNow(),
    stop: () => stopDraw("stop"),
    stoppable: () => stoppable(),
    // Cleared texts (put, above): held(id) is true while a file of that entry holds a
    // text that is not cleared (untrusted is the older name); cleared(file, text).
    held: (id) => isUntrusted(id || state.entry),
    untrusted: (id) => isUntrusted(id || state.entry),
    cleared: (file, text) => FILES.includes(file) && isCleared(file, text),
    isLive: () => state.live,
    on(event, fn) {
      if (!listeners[event]) throw new Error(`Playground.on: unknown event ${event}`);
      listeners[event].add(fn);
      return () => listeners[event].delete(fn);
    },
    editor,
  });

  {
    // Python (about 28 MB on a first visit, PY_MB) loads only when the visitor asks for it:
    // Run, a "Try" edit, or typing in the editor. Nobody who only looks pays for it.
    $("run").disabled = false;
    const saveData = navigator.connection && navigator.connection.saveData;
    const reducedData = window.matchMedia("(prefers-reduced-data: reduce)").matches;
    // On phones and tablets (narrow, or a touch screen with no hover), Save-Data and
    // reduced-data a keystroke is not consent; Run and Try still are.
    const handheld = window.matchMedia("(max-width: 599px), (hover: none) and (pointer: coarse)").matches;
    onDemandEdit = !(saveData || reducedData || handheld);
    restLine();
  }
})();
