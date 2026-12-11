// Page logic for the playground (#playground): the skill's pattern templates in an editor.
// Static first (pre-rendered chart, code, checker result). Python loads in a Web Worker
// only when it is wanted: on desktop when the playground comes within one viewport
// height, on phones and Save-Data behind a Start button, and anywhere on a [data-run]
// click or a press of Run. Every Run redraws the chart and re-runs the skill's checker.
"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const section = $("playground");
  const config = JSON.parse($("config").textContent);
  const BASE = new URL(".", location.href).href;
  const STAGES = ["runtime", "packages", "seaborn", "code", "fonts"];
  const START_TIMEOUT_MS = 180000;
  const RUN_TIMEOUT_MS = 20000;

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
    busy: null,             // the run in flight (a promise), or null
    runSeq: 0,
  };
  const blobUrls = new Set();
  let booted = null;      // boot(): the manifest and the first entry's code, loaded once
  // Wrap a handler that needs the manifest: load it first (no Python), then run it.
  const needs = (fn) => (...args) => boot().then((ok) => (ok ? fn(...args) : undefined));

  // #status lives in the playground's head (an older header may still carry one too).
  const status = section.querySelector("#status") || $("status");
  const setStatus = (text, live) => { status.textContent = text; status.classList.toggle("live", !!live); };
  const runState = (t) => { $("run-state").textContent = t; };
  const entryRec = (id = state.entry) => manifest && manifest.entries.find((e) => e.id === id);
  const hasBefore = (rec) => !!(rec && rec.variants && rec.variants.before);
  const isNpz = (rec) => !!rec && (rec.data_kind === "npz" || /\.npz$/i.test(rec.data_as || ""));
  const baseName = (p) => String(p || "").split("/").pop();
  const dataName = (rec = entryRec()) => baseName(rec ? rec.data_as : "data.csv") || "data.csv";
  const fileName = (script) => (script === "skill" ? "skill.py" : script === "before" ? "plain.py" : dataName());
  const playable = () => manifest.entries.filter((e) => e.playground !== false);
  const groupOf = (rec) => rec.group || baseName(rec.pattern_file || rec.pattern).replace(/\.md$/, "");
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------------------------ editor
  const editor = window.DemoEditor.create({
    textarea: $("code"), hl: $("hl"), gutter: $("gutter"),
    onRun: () => run(),
    onChange: () => {
      const t = texts();
      if (t && !$("code").readOnly) t[state.file] = editor.value;
      updateDirty();
    },
    onLines: (n) => { $("pg-lines").textContent = `${n} line${n === 1 ? "" : "s"}`; },
  });
  editor.set($("code").value, "python");
  if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) {
    for (const k of section.querySelectorAll(".kbd-hint")) k.textContent = "⌘ + Enter";
  }

  const texts = () => state.texts[state.entry];
  function updateDirty() {
    const t = texts(), o = state.originals[state.entry];
    const dirty = !!(t && o && (t.skill !== o.skill || t.before !== o.before || t.data !== o.data));
    $("dirty").hidden = !dirty;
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
      runState(`${dataName(rec)} is binary, so this is a read-only listing of its arrays. Run loads the shipped file.`);
      return;
    }
    editor.set(t[file], file === "data" ? "csv" : "python");
    if (file !== "data") showOutput(file);
    else if (state.live) runState(`Editing ${dataName(rec)}: Run redraws ${fileName(state.script)} with your numbers.`);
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
  for (const b of section.querySelectorAll(".vs")) {
    b.addEventListener("click", needs(() => { showFile(b.dataset.file); }));
  }

  // ------------------------------------------------------------------ output
  function countsText(c) {
    const parts = [`${c.ERROR} error${c.ERROR === 1 ? "" : "s"}`, `${c.STYLE} style`];
    if (c.WARN) parts.push(`${c.WARN} warn`);
    return (c.ERROR === 0 && c.STYLE === 0 ? "✓ " : "") + parts.join(" · ");
  }
  function showChecker(counts, issues) {
    const el = $("check-count");
    el.textContent = countsText(counts);
    const clean = counts.ERROR === 0 && counts.STYLE === 0;
    el.classList.toggle("clean", clean);
    el.classList.toggle("dirty", !clean);
    const ul = $("issues");
    ul.replaceChildren();
    if (!issues.length) {
      const li = document.createElement("li"); li.className = "none"; li.textContent = "No issues."; ul.append(li);
    }
    for (const i of issues) {
      const li = document.createElement("li");
      const s = document.createElement("span");
      s.className = `sev sev-${i.severity.toLowerCase()}`; s.textContent = i.severity;
      li.append(s, " ", i.message);
      ul.append(li);
    }
  }
  function setVsCount(variant, counts) {
    const el = $(`vs-${variant}-count`);
    if (!counts) { el.textContent = ""; return; }
    const n = counts.ERROR + counts.STYLE;
    el.textContent = n === 0 ? "✓ clean" : `${n} issue${n === 1 ? "" : "s"}`;
    el.classList.toggle("clean", n === 0);
  }
  // The build-time image for a variant: its pre-render, or the gallery tile for the skill.
  function prerender(rec, script) {
    const v = rec.variants[script];
    if (!v) return null;
    const src = v.prerender || (script === "skill" ? rec.tile : null);
    return src ? { src, size: v.size_px || rec.tile_size || [0, 0] } : null;
  }

  // Show the live result for a script if there is one, else the build-time pre-render.
  function showOutput(script) {
    const rec = entryRec();
    if (script === "before" && !hasBefore(rec)) script = "skill";
    state.script = script;
    $("out-label").textContent = fileName(script);
    for (const b of section.querySelectorAll(".vs")) b.classList.toggle("on", b.dataset.file === script);
    const live = state.results[state.entry] && state.results[state.entry][script];
    const img = $("out-img");
    const prefix = script === "skill" ? "With the skill: " : "Plain matplotlib: ";
    if (live) {
      img.src = live.url;
      img.width = live.size_px[0]; img.height = live.size_px[1];
      img.alt = prefix + live.alt;
      showChecker(live.counts, live.issues);
      $("timing").textContent = live.timing;
    } else if (rec) {
      const v = rec.variants[script];
      const pre = prerender(rec, script);
      if (pre) { img.src = pre.src; img.width = pre.size[0]; img.height = pre.size[1]; }
      img.alt = prefix + (v.alt || "");
      showChecker(v.counts, v.issues);
      $("timing").textContent = `Pre-rendered at build time by matplotlib ${manifest.native_versions.matplotlib}.` +
        (state.live ? " Press Run to draw it live." : " Live Python replaces it as soon as it loads.");
    }
    $("out").classList.remove("stale");
    $("run-error").hidden = true;
    $("dl-png").disabled = !live;
    $("dl-svg").disabled = !state.live;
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

  async function loadTexts(rec) {
    if (state.texts[rec.id]) return;
    const get = async (rel) => { const r = await fetch(rel); if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`); return r.text(); };
    const [skill, before, data] = await Promise.all([
      get(rec.variants.skill.script),
      hasBefore(rec) ? get(rec.variants.before.script) : Promise.resolve(""),
      isNpz(rec) ? Promise.resolve(null) : get(rec.data),
    ]);
    if (isNpz(rec)) state.listings[rec.id] = npzListing(rec);
    state.originals[rec.id] = { skill, before, data };
    state.texts[rec.id] = { skill, before, data };
  }

  function renderPresets(rec) {
    const list = $("preset-list");
    list.replaceChildren();
    for (const p of rec.presets || []) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "ps-chip preset"; b.dataset.preset = p.id; b.textContent = p.label;
      list.append(b);
    }
    list.closest(".presets").hidden = !(rec.presets || []).length;
    $("preset-hint").textContent = "";
  }

  // The picker: one chip per pattern group, and a <select> of that group's entries.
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
    sel.disabled = members.length < 2;
  }

  // Per-entry chrome: the plain.py tab and thumbnail exist only with a before script;
  // the data tab and download are named after the file the script reads.
  function entryChrome(rec) {
    const before = hasBefore(rec);
    $("tab-before").hidden = !before;
    section.querySelector('.vs[data-file="before"]').hidden = !before;
    $("tab-data").textContent = dataName(rec);
    $("dl-data").textContent = dataName(rec);
  }

  async function selectEntry(id, opts = {}) {
    const rec = entryRec(id);
    if (!rec) return false;
    fillPicker(id);
    state.entry = id;
    try { await loadTexts(rec); } catch (err) { runState(`Could not load the code: ${err.message}`); return false; }
    if (state.entry !== id) return false;
    entryChrome(rec);
    renderPresets(rec);
    const res = state.results[id] || {};
    const pre = prerender(rec, "skill");
    $("vs-skill").src = res.skill ? res.skill.url : pre.src;
    setVsCount("skill", rec.variants.skill.counts);
    if (hasBefore(rec)) {
      $("vs-before").src = res.before ? res.before.url : prerender(rec, "before").src;
      setVsCount("before", rec.variants.before.counts);
    }
    $("attrib").firstChild.textContent = `Data: ${rec.source} (license: ${rec.license}). `;
    showFile("skill");
    updateDirty();
    // Live: draw both scripts for an entry the first time it is opened.
    if (opts.autoRun !== false && state.live && !res.skill) await drawEntry(id);
    return true;
  }
  async function drawEntry(id) {
    await run({ script: "skill", queue: true });
    if (state.entry === id && hasBefore(entryRec(id))) await run({ script: "before", quiet: true, queue: true });
  }
  section.querySelector("#pg-pattern").addEventListener("click", needs((e) => {
    const c = e.target.closest("[data-group]");
    if (!c) return;
    const first = playable().find((x) => groupOf(x) === c.dataset.group);
    if (first && groupOf(entryRec()) !== c.dataset.group) selectEntry(first.id);
  }));
  $("pg-entry").addEventListener("change", needs((e) => selectEntry(e.target.value)));

  // ------------------------------------------------------------------ presets
  function applyPreset(presetId) {
    const rec = entryRec();
    const p = rec && (rec.presets || []).find((x) => x.id === presetId);
    if (!p) return null;
    const t = texts();
    let code = t.skill;
    // Apply to the current code when it still contains the text; otherwise start from the original.
    if (!p.edits.every((ed) => code.includes(ed.old))) code = state.originals[state.entry].skill;
    const changed = [];
    for (const ed of p.edits) {
      const at = code.indexOf(ed.old);
      if (at < 0) continue;
      code = code.slice(0, at) + ed.new + code.slice(at + ed.old.length);
      changed.push(code.slice(0, at).split("\n").length);
    }
    t.skill = code;
    showFile("skill");
    editor.mark(changed, "changed");
    if (changed.length) editor.reveal(changed[0]);
    updateDirty();
    $("preset-hint").textContent = p.hint;
    return run({ script: "skill", keepMarks: true, queue: true });
  }
  $("preset-list").addEventListener("click", needs((e) => {
    const b = e.target.closest(".preset");
    if (b) applyPreset(b.dataset.preset);
  }));

  $("reset").addEventListener("click", needs(() => {
    const o = state.originals[state.entry];
    if (!o) return;
    state.texts[state.entry] = { ...o };
    $("preset-hint").textContent = "";
    showFile(state.file);
    updateDirty();
    if (state.live) run({ script: state.file === "data" ? state.script : state.file });
  }));

  // ------------------------------------------------------------------ downloads
  function download(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const stem = () => `${state.entry}-${state.script === "skill" ? "skill" : "plain"}`;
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
    } catch (err) { runState(`SVG export failed: ${err.message}`); }
    $("dl-svg").disabled = !state.live;
  });
  $("dl-py").addEventListener("click", needs(() => {
    const t = texts();
    if (!t) return;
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
    if (!isNpz(rec)) { download(dataName(rec), new Blob([t.data], { type: "text/csv" })); return; }
    try {
      const r = await fetch(rec.data);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      download(dataName(rec), await r.blob());
    } catch (err) { runState(`Download failed: ${err.message}`); }
  }));

  // ------------------------------------------------------------------ loader
  const loader = $("loader");
  const stagesEl = $("loader-stages");
  let tStart = 0;
  let ticker = null;
  let stageItems = {};

  function showLoader(label) {
    loader.hidden = false;
    stagesEl.replaceChildren();
    stageItems = {};
    $("loader-bar").value = 0;
    $("loader-label").textContent = label || "Starting Python…";
    tStart = performance.now();
    clearInterval(ticker);
    ticker = setInterval(() => { $("loader-time").textContent = `${((performance.now() - tStart) / 1000).toFixed(0)} s`; }, 250);
  }
  function progress(msg) {
    let li = stageItems[msg.key];
    if (!li) { li = document.createElement("li"); stageItems[msg.key] = li; stagesEl.append(li); }
    if (msg.state === "start") {
      li.className = "active"; li.textContent = `${msg.label}…`;
      $("loader-label").textContent = msg.label;
      setStatus(`Loading: ${msg.label}`);
      runState(`Python is loading: ${msg.label}…`);
    } else {
      li.className = "done"; li.textContent = `${msg.label} ✓ ${(msg.ms / 1000).toFixed(1)} s`;
      $("loader-bar").value = STAGES.indexOf(msg.key) + 1;
    }
  }
  function hideLoader() { clearInterval(ticker); loader.hidden = true; }

  function fail(reason) {
    hideLoader();
    const p = $("failed");
    p.hidden = false;
    p.textContent = `Live Python could not start in this browser (${reason}). The chart, code and checker result above are still the real output: they were pre-rendered by the same code at build time.`;
    setStatus("Pre-rendered (live unavailable)");
    runState("Live Python is unavailable in this browser.");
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

  async function startWorker() {
    const w = await makeWorker();
    let readyResolve, readyReject;
    const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") progress(m);
      else if (m.type === "ready") readyResolve(m);
      else if (m.type === "error" && m.stage === "init") readyReject(new Error(m.message));
      else if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        m.type === "error" ? p.reject(new Error(m.message)) : p.resolve(m);
      }
    };
    w.onerror = (e) => { const err = new Error(e.message || "worker error"); readyReject(err); rejectAll(err); };
    w.postMessage({ type: "init", base: BASE, pyodide_cdn: config.pyodide_cdn, seaborn: manifest.seaborn_bundle.path });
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

  async function restartPython() {
    if (worker) worker.terminate();
    worker = null;
    rejectAll(new Error("Python restarted"));
    state.live = false;
    setStatus("Restarting Python…");
    showLoader("Restarting Python…");
    try { info = await startWorker(); } catch (err) { fail(err.message); return false; }
    hideLoader();
    state.live = true;
    setStatus("Live ✓", true);
    return true;
  }

  function callRender(script, formats) {
    const rec = entryRec();
    const t = texts();
    const data = isNpz(rec) ? { data: rec.data } : { data_text: t.data };
    return call({
      type: "render", entry: rec.id, variant: script, code: t[script], ...data,
      data_as: rec.data_as, formats: formats || ["png"],
    }, RUN_TIMEOUT_MS);
  }

  // ------------------------------------------------------------------ run
  // A press of Run while a run is in flight is dropped; the page's own runs (opening an
  // entry, a preset, a [data-run] link) pass queue: true and wait their turn instead.
  async function run(opts = {}) {
    if (!state.live) { ensureLive("run"); return; }
    if (state.busy) {
      if (!opts.queue) return;
      while (state.busy) await state.busy.catch(() => {});
      if (!state.live) return;
    }
    let done;
    state.busy = new Promise((res) => { done = res; });
    try { await runOnce(opts); } finally { const d = done; state.busy = null; d(); }
  }

  async function runOnce(opts) {
    const script = opts.script || (state.file === "data" ? state.script : state.file);
    const entry = state.entry;
    const seq = ++state.runSeq;
    $("run").disabled = true;
    $("out").classList.add("running");
    runState(`Running ${fileName(script)}…`);
    let r;
    try {
      r = await callRender(script);
    } catch (err) {
      $("out").classList.remove("running");
      if (err.timeout) {
        showError(script, { message: `Stopped: ${fileName(script)} ran for more than ${RUN_TIMEOUT_MS / 1000} s.`, traceback: "Python was restarted. An endless loop is the usual cause.", line: null });
        if (await restartPython()) { $("run").disabled = false; runState("Python restarted. Ready."); }
      } else {
        $("run").disabled = false;
        showError(script, { message: `The worker failed: ${err.message}`, traceback: "", line: null });
      }
      return;
    }
    $("run").disabled = false;
    $("out").classList.remove("running");
    if (seq !== state.runSeq || entry !== state.entry) return; // a newer run or another entry owns the view

    const rec = entryRec();
    if (!r.ok) {
      if (!opts.quiet || script === state.script) showError(script, r.error, r.stdout);
      return;
    }
    const blob = new Blob([r.files.png], { type: "image/png" });
    const url = URL.createObjectURL(blob);
    blobUrls.add(url);
    const store = state.results[entry] || (state.results[entry] = {});
    const old = store[script];
    const py = info.versions.python;
    store[script] = {
      url, blob, size_px: r.size_px, counts: r.counts, issues: r.issues, alt: r.alt,
      timing: `Drawn live in your browser by CPython ${py} in WebAssembly (Pyodide ${info.pyodide}, matplotlib ${info.versions.matplotlib}): ` +
        `${r.ms} ms to run, ${r.inspect_ms} ms to check.` + (r.nfigs > 1 ? ` The script made ${r.nfigs} figures; this is the last one.` : ""),
    };
    if (old) setTimeout(() => { if (blobUrls.has(old.url)) { URL.revokeObjectURL(old.url); blobUrls.delete(old.url); } }, 2000);
    $(`vs-${script}`).src = url;
    setVsCount(script, r.counts);
    if (!opts.quiet || script === state.script) {
      showOutput(script);
      if (!opts.keepMarks) editor.mark([], "");
    }
    const out = $("stdout-box");
    out.hidden = !r.stdout;
    $("stdout").textContent = r.stdout || "";
    runState(`${fileName(script)} ran in ${r.ms} ms · checker: ${countsText(r.counts)}`);
    if (rec) window.__demo.last = { entry, script, counts: r.counts, size_px: r.size_px };
  }

  function showError(script, err, stdout) {
    showOutput(script);
    // Keep the last good chart, dimmed, and put the error next to it.
    $("out").classList.add("stale");
    $("run-error").hidden = false;
    $("err-head").textContent = err.line ? `${err.message} (line ${err.line} of ${fileName(script)})` : err.message;
    $("err-tb").textContent = err.traceback || "";
    $("err-tb").hidden = !err.traceback;
    if (stdout) { $("stdout-box").hidden = false; $("stdout").textContent = stdout; }
    runState(`${fileName(script)} raised an error.`);
    if (err.line && state.file === script) { editor.mark([err.line], "err"); editor.reveal(err.line); }
    window.__demo.lastError = { script, ...err };
  }

  $("run").addEventListener("click", () => run());

  // ------------------------------------------------------------------ start Python
  window.__demo = { results: {} };
  let livePromise = null;

  // Start Python once, whoever asks first (the observer, Start, Run, a [data-run] link).
  function ensureLive(reason) {
    if (!livePromise) {
      document.documentElement.dataset.pyStart = reason || "unknown";
      livePromise = boot().then((ok) => (ok ? goLive() : undefined));
    }
    return livePromise;
  }

  async function goLive() {
    $("start").hidden = true;
    showLoader();
    try { info = await startWorker(); } catch (err) { fail(String(err.message || err)); return; }
    hideLoader();
    state.live = true;
    setStatus("Live ✓", true);
    $("live-chip").hidden = false;
    document.documentElement.dataset.ready = "1";
    $("run").disabled = false;
    runState("Python is ready.");
    // Draw the open entry live: the skill script, then plain matplotlib for the side-by-side.
    const entry = state.entry;
    const keep = state.file;
    await run({ script: "skill", quiet: keep !== "skill", keepMarks: true, queue: true });
    if (state.entry === entry && hasBefore(entryRec(entry))) await run({ script: "before", quiet: true, queue: true });
    runState("Ready. Edit the code, then press Run.");
    const res = state.results[config.hero] || {};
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
          w.postMessage({ type: "init", base: BASE, pyodide_cdn: config.pyodide_cdn, seaborn: manifest.seaborn_bundle.path });
        });
        w.terminate();
        return Math.round(performance.now() - t0);
      },
    });
    document.documentElement.dataset.live = "1";
  }

  // ------------------------------------------------------------------ [data-run] links
  // Any element on the page may carry data-run="<entry>" or "<entry>:<preset>", and
  // optionally data-step="N" (a step of the ladder, loaded as an edited skill.py).
  // A click is consent to start Python, on phones too.
  async function openRun(spec, step) {
    const [id, preset] = String(spec).split(":");
    section.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    if (location.hash !== "#playground") history.replaceState(null, "", "#playground");
    if (!(await boot())) return;
    if (!entryRec(id)) { runState(`No chart called ${id} in this build.`); return; }
    ensureLive("data-run");
    await selectEntry(id, { autoRun: false });
    if (state.entry !== id) return;
    if (step != null && step !== "") await loadStep(entryRec(id), step);
    else if (preset) await applyPreset(preset);
    else if (state.live && !(state.results[id] && state.results[id].skill)) await drawEntry(id);
    else if (state.live) showOutput("skill");
    if (state.live && state.entry === id && hasBefore(entryRec(id)) && !(state.results[id] && state.results[id].before)) {
      await run({ script: "before", quiet: true, queue: true });
    }
    window.__demo.opened = { entry: id, preset: preset || null, step: step ?? null };
  }

  async function loadStep(rec, step) {
    const n = String(step).replace(/[^0-9]/g, "");
    const listed = manifest.steps && manifest.steps.steps && manifest.steps.steps[Number(n)];
    const rel = (listed && listed.script) || `py/steps/${rec.pattern}/${n}.py`;
    let code;
    try {
      const r = await fetch(rel);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      code = await r.text();
    } catch (err) { runState(`Could not load step ${n}: ${err.message}`); return; }
    texts().skill = code;
    showFile("skill");
    updateDirty();
    $("preset-hint").textContent = `Step ${Number(n) + 1} of the ladder above, loaded as an edited skill.py. Reset restores the template.`;
    await run({ script: "skill", queue: true });
  }

  document.addEventListener("click", (e) => {
    const el = e.target.closest && e.target.closest("[data-run]");
    if (!el || !el.dataset.run || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const dlg = el.closest("dialog");
    if (dlg && dlg.open) dlg.close(); // e.g. the gallery's detail view
    openRun(el.dataset.run, el.dataset.step);
  });

  // ------------------------------------------------------------------ boot
  // The manifest (and the open entry's files) load only when the playground is wanted:
  // Python starting, or a control that needs them. Until then the markup is the build's.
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
    setVsCount("skill", rec.variants.skill.counts);
    if (hasBefore(rec)) setVsCount("before", rec.variants.before.counts);
    // Keep any typing that happened before the shipped text arrived.
    if ($("code").value !== state.texts[rec.id].skill) state.texts[rec.id].skill = $("code").value;
    updateDirty();
    return true;
  }

  {
    $("run").disabled = false; // Run before Python is up starts it
    const saveData = navigator.connection && navigator.connection.saveData;
    const reducedData = window.matchMedia("(prefers-reduced-data: reduce)").matches;
    if (saveData || reducedData || window.matchMedia("(max-width: 599px)").matches) {
      // Phones, Save-Data and reduced-data: only on request.
      $("start").hidden = false;
      runState("Press Start Python or Run to load Python (about 30 MB, first visit only).");
      $("start-btn").addEventListener("click", () => ensureLive("button"), { once: true });
    } else if ("IntersectionObserver" in window) {
      // Desktop: when the playground comes within one viewport height.
      const io = new IntersectionObserver((items) => {
        if (items.some((i) => i.isIntersecting)) { io.disconnect(); ensureLive("near"); }
      }, { rootMargin: "100% 0px 100% 0px" });
      io.observe(section);
    } else {
      ensureLive("no-observer");
    }
  }
})();
