// Page logic: a code playground for the skill's pattern templates.
// Static first (pre-rendered chart, code, checker result), then Python loads in a
// Web Worker and every Run redraws the chart and re-runs the skill's checker.
"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const config = JSON.parse($("config").textContent);
  const BASE = new URL(".", location.href).href;
  const STAGES = ["runtime", "packages", "seaborn", "code", "fonts"];
  const START_TIMEOUT_MS = 180000;
  const RUN_TIMEOUT_MS = 20000;
  const FILES = { skill: "skill.py", before: "plain.py", data: "data.csv" };

  // ------------------------------------------------------------------ state
  let manifest = null;
  const state = {
    entry: config.hero,
    file: "skill",          // tab shown in the editor
    script: "skill",        // which script the output shows (data.csv runs the last script)
    texts: {},              // entryId -> { skill, before, data } as edited
    originals: {},          // entryId -> { skill, before, data } as shipped
    results: {},            // entryId -> { skill, before } latest successful live result
    live: false,
    busy: false,
    runSeq: 0,
  };
  const blobUrls = new Set();

  const status = $("status");
  const setStatus = (text, live) => { status.textContent = text; status.classList.toggle("live", !!live); };
  const runState = (t) => { $("run-state").textContent = t; };
  const entryRec = (id = state.entry) => manifest && manifest.entries.find((e) => e.id === id);

  // ------------------------------------------------------------------ editor
  const editor = window.DemoEditor.create({
    textarea: $("code"), hl: $("hl"), gutter: $("gutter"),
    onRun: () => run(),
    onChange: () => {
      const t = texts();
      if (t) t[state.file] = editor.value;
      updateDirty();
    },
  });
  editor.set($("code").value, "python");
  if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) {
    for (const k of document.querySelectorAll(".kbd-hint")) k.textContent = "⌘ + Enter";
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
    if (!t) return;
    state.file = file;
    for (const b of document.querySelectorAll(".tab")) {
      const on = b.dataset.file === file;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    $("editor").setAttribute("aria-labelledby", `tab-${file}`);
    editor.set(t[file], file === "data" ? "csv" : "python");
    if (file !== "data") showOutput(file);
    else if (state.live) runState(`Editing data.csv: Run redraws ${FILES[state.script]} with your numbers.`);
  }
  const tabs = [...document.querySelectorAll(".tab")];
  tabs.forEach((b, i) => {
    b.addEventListener("click", () => showFile(b.dataset.file));
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      showFile(next.dataset.file);
    });
  });
  for (const b of document.querySelectorAll(".vs")) {
    b.addEventListener("click", () => { showFile(b.dataset.file); });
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
    el.textContent = counts.ERROR + counts.STYLE === 0 ? "✓ clean" : `${counts.ERROR + counts.STYLE} issue${counts.ERROR + counts.STYLE === 1 ? "" : "s"}`;
    el.classList.toggle("clean", counts.ERROR + counts.STYLE === 0);
  }

  // Show the live result for a script if there is one, else the build-time pre-render.
  function showOutput(script) {
    state.script = script;
    $("out-label").textContent = FILES[script];
    for (const b of document.querySelectorAll(".vs")) b.classList.toggle("on", b.dataset.file === script);
    const rec = entryRec();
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
      img.src = v.prerender;
      img.width = v.size_px[0]; img.height = v.size_px[1];
      img.alt = prefix + v.alt;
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
  async function loadTexts(rec) {
    if (state.texts[rec.id]) return;
    const get = async (rel) => { const r = await fetch(rel); if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`); return r.text(); };
    const [skill, before, data] = await Promise.all([get(rec.variants.skill.script), get(rec.variants.before.script), get(rec.data)]);
    state.originals[rec.id] = { skill, before, data };
    state.texts[rec.id] = { skill, before, data };
  }

  function renderPresets(rec) {
    const list = $("preset-list");
    list.replaceChildren();
    for (const p of rec.presets) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "preset"; b.dataset.preset = p.id; b.textContent = p.label;
      list.append(b);
    }
    $("preset-hint").textContent = "";
  }

  async function selectEntry(id) {
    const rec = entryRec(id);
    if (!rec) return;
    for (const b of document.querySelectorAll(".pat")) b.setAttribute("aria-pressed", String(b.dataset.entry === id));
    state.entry = id;
    try { await loadTexts(rec); } catch (err) { runState(`Could not load the code: ${err.message}`); return; }
    if (state.entry !== id) return;
    renderPresets(rec);
    $("vs-skill").src = (state.results[id] && state.results[id].skill) ? state.results[id].skill.url : rec.variants.skill.prerender;
    $("vs-before").src = (state.results[id] && state.results[id].before) ? state.results[id].before.url : rec.variants.before.prerender;
    setVsCount("skill", rec.variants.skill.counts);
    setVsCount("before", rec.variants.before.counts);
    $("attrib").firstChild.textContent = `Data: ${rec.source} (license: ${rec.license}). `;
    showFile("skill");
    updateDirty();
    // Live: draw both scripts for a pattern the first time it is opened.
    if (state.live && !(state.results[id] && state.results[id].skill)) {
      await run({ script: "skill" });
      if (state.entry === id) await run({ script: "before", quiet: true });
    }
  }
  for (const b of document.querySelectorAll(".pat")) b.addEventListener("click", () => selectEntry(b.dataset.entry));

  // ------------------------------------------------------------------ presets
  $("preset-list").addEventListener("click", (e) => {
    const b = e.target.closest(".preset");
    if (!b) return;
    const rec = entryRec();
    const p = rec && rec.presets.find((x) => x.id === b.dataset.preset);
    if (!p) return;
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
    run({ script: "skill", keepMarks: true });
  });

  $("reset").addEventListener("click", () => {
    const o = state.originals[state.entry];
    if (!o) return;
    state.texts[state.entry] = { ...o };
    $("preset-hint").textContent = "";
    showFile(state.file);
    updateDirty();
    if (state.live) run({ script: state.file === "data" ? state.script : state.file });
  });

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
  $("dl-py").addEventListener("click", () => {
    const t = texts();
    if (!t) return;
    // The page injects plt, sns, np, pd and Path; a standalone script needs the imports.
    const head = "# /// script\n# requires-python = \">=3.11\"\n# dependencies = [\"matplotlib\", \"seaborn\", \"numpy\", \"pandas\"]\n# ///\n" +
      "# From the matplotlib skill's live playground. Run next to data.csv: uv run chart.py\n" +
      "from pathlib import Path\n\nimport matplotlib.pyplot as plt\nimport numpy as np\nimport pandas as pd\nimport seaborn as sns\n\n";
    const tail = "\n\nplt.gcf().savefig(\"chart.png\", dpi=150, bbox_inches=\"tight\")\n";
    download(`${stem()}.py`, new Blob([head + t[state.script].replace(/\s+$/, "") + tail], { type: "text/x-python" }));
  });
  $("dl-data").addEventListener("click", () => {
    const t = texts();
    if (t) download("data.csv", new Blob([t.data], { type: "text/csv" }));
  });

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
    return call({
      type: "render", entry: rec.id, variant: script, code: t[script], data_text: t.data,
      data_as: rec.data_as, formats: formats || ["png"],
    }, RUN_TIMEOUT_MS);
  }

  // ------------------------------------------------------------------ run
  async function run(opts = {}) {
    if (!state.live) { if (!worker && !$("start").hidden) goLive(); return; }
    if (state.busy) return;
    const script = opts.script || (state.file === "data" ? state.script : state.file);
    const entry = state.entry;
    const seq = ++state.runSeq;
    state.busy = true;
    $("run").disabled = true;
    $("out").classList.add("running");
    runState(`Running ${FILES[script]}…`);
    let r;
    try {
      r = await callRender(script);
    } catch (err) {
      state.busy = false;
      $("out").classList.remove("running");
      if (err.timeout) {
        showError(script, { message: `Stopped: ${FILES[script]} ran for more than ${RUN_TIMEOUT_MS / 1000} s.`, traceback: "Python was restarted. An endless loop is the usual cause.", line: null });
        if (await restartPython()) { $("run").disabled = false; runState("Python restarted. Ready."); }
      } else {
        $("run").disabled = false;
        showError(script, { message: `The worker failed: ${err.message}`, traceback: "", line: null });
      }
      return;
    }
    state.busy = false;
    $("run").disabled = false;
    $("out").classList.remove("running");
    if (seq !== state.runSeq || entry !== state.entry) return; // a newer run or another pattern owns the view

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
      const marks = opts.keepMarks;
      showOutput(script);
      if (!marks) editor.mark([], "");
    }
    const out = $("stdout-box");
    out.hidden = !r.stdout;
    $("stdout").textContent = r.stdout || "";
    runState(`${FILES[script]} ran in ${r.ms} ms · checker: ${countsText(r.counts)}`);
    if (rec) window.__demo.last = { entry, script, counts: r.counts, size_px: r.size_px };
  }

  function showError(script, err, stdout) {
    showOutput(script);
    // Keep the last good chart, dimmed, and put the error next to it.
    $("out").classList.add("stale");
    $("run-error").hidden = false;
    $("err-head").textContent = err.line ? `${err.message} (line ${err.line} of ${FILES[script]})` : err.message;
    $("err-tb").textContent = err.traceback || "";
    $("err-tb").hidden = !err.traceback;
    if (stdout) { $("stdout-box").hidden = false; $("stdout").textContent = stdout; }
    runState(`${FILES[script]} raised an error.`);
    if (err.line && state.file === script) { editor.mark([err.line], "err"); editor.reveal(err.line); }
    window.__demo.lastError = { script, ...err };
  }

  $("run").addEventListener("click", () => run());

  // ------------------------------------------------------------------ boot
  window.__demo = { results: {} };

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
    // Draw the open pattern live: the skill script, then plain matplotlib for the side-by-side.
    const entry = state.entry;
    const keep = state.file;
    await run({ script: "skill", quiet: keep !== "skill" });
    if (state.entry === entry) await run({ script: "before", quiet: true });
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

  (async () => {
    try {
      manifest = await (await fetch("manifest.json")).json();
      await loadTexts(entryRec());
    } catch (err) { fail(`could not load the page data: ${err.message}`); return; }
    const rec = entryRec();
    setVsCount("skill", rec.variants.skill.counts);
    setVsCount("before", rec.variants.before.counts);
    // Keep any typing that happened before the shipped text arrived.
    if ($("code").value !== state.texts[rec.id].skill) state.texts[rec.id].skill = $("code").value;
    updateDirty();
    // Automatic on desktop; a button on Save-Data or narrow screens.
    const saveData = navigator.connection && navigator.connection.saveData;
    if (saveData || window.matchMedia("(max-width: 599px)").matches) {
      $("start").hidden = false;
      runState("Press Run to start Python (about 30 MB, first visit only).");
      $("run").disabled = false;
      $("start-btn").addEventListener("click", goLive, { once: true });
    } else {
      goLive();
    }
  })();
})();
