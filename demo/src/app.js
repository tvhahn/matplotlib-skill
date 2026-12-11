// Page logic: static-first wipe, then upgrade both halves to live Pyodide renders.
"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const config = JSON.parse($("config").textContent);
  const BASE = new URL(".", location.href).href;
  const STAGES = ["runtime", "packages", "seaborn", "code", "fonts", "render"];
  const START_TIMEOUT_MS = 180000;

  // ------------------------------------------------------------------ wipe
  const wipe = $("wipe");
  const range = $("wipe-range");
  const setPos = (p) => wipe.style.setProperty("--pos", `${p}%`);
  range.addEventListener("input", () => setPos(range.value));
  for (const b of document.querySelectorAll(".toggle button")) {
    b.addEventListener("click", () => {
      const showSkill = b.dataset.show === "skill";
      setPos(showSkill ? 0 : 100);
      range.value = showSkill ? 0 : 100;
      for (const o of document.querySelectorAll(".toggle button")) {
        o.setAttribute("aria-pressed", String(o === b));
      }
    });
  }
  // Narrow screens start on the skill side, matching the pressed toggle button.
  const narrow = window.matchMedia("(max-width: 599px)");
  const syncNarrow = () => { if (narrow.matches) { setPos(0); range.value = 0; } else { setPos(50); range.value = 50; } };
  narrow.addEventListener("change", syncNarrow);
  syncNarrow();

  // ------------------------------------------------------------------ status
  const status = $("status");
  const setStatus = (text, live) => { status.textContent = text; status.classList.toggle("live", !!live); };

  function badge(side, counts, issues) {
    const el = $(`badge-${side}`);
    const parts = [`${counts.ERROR} error${counts.ERROR === 1 ? "" : "s"}`, `${counts.STYLE} style`];
    if (counts.WARN) parts.push(`${counts.WARN} warn`);
    const clean = counts.ERROR === 0 && counts.STYLE === 0;
    el.querySelector(".count").textContent = (clean ? "✓ " : "") + parts.join(" · ");
    el.classList.toggle("clean", clean);
    el.classList.toggle("dirty", !clean);
    if (!issues) return;
    const ul = el.querySelector(".issues");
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

  // Colour the static badges from their text (they were baked at build time).
  for (const side of ["before", "skill"]) {
    const t = $(`badge-${side}`).querySelector(".count").textContent;
    $(`badge-${side}`).classList.add(t.startsWith("✓") ? "clean" : "dirty");
  }

  // ------------------------------------------------------------------ loader
  const loader = $("loader");
  const stagesEl = $("loader-stages");
  let tStart = 0;
  let ticker = null;
  const stageItems = {};

  function showLoader() {
    loader.hidden = false;
    tStart = performance.now();
    ticker = setInterval(() => { $("loader-time").textContent = `${((performance.now() - tStart) / 1000).toFixed(0)} s`; }, 250);
  }
  function progress(msg) {
    let li = stageItems[msg.key];
    if (!li) { li = document.createElement("li"); stageItems[msg.key] = li; stagesEl.append(li); }
    if (msg.state === "start") {
      li.className = "active"; li.textContent = `${msg.label}…`;
      $("loader-label").textContent = msg.label;
      setStatus(`Loading: ${msg.label}`);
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
    p.textContent = `Live Python could not run in this browser (${reason}). The two charts above are still the real output: they were pre-rendered by the same code at build time.`;
    setStatus("Pre-rendered (live unavailable)");
  }

  // ------------------------------------------------------------------ worker
  let worker = null;
  let nextId = 1;
  const pending = new Map();
  const call = (msg) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    worker.postMessage({ ...msg, id });
  });

  async function makeWorker() {
    // A blob: worker inherits this page's Content-Security-Policy, so the CSP's
    // connect-src also binds the worker that does all the network fetching.
    const src = await (await fetch("worker.js")).text();
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    return w;
  }

  async function goLive() {
    $("start").hidden = true;
    $("timing").textContent += " Now redrawing both, live, in your browser…";
    showLoader();
    let manifest;
    try {
      manifest = await (await fetch("manifest.json")).json();
      worker = await makeWorker();
    } catch (err) { fail(String(err.message || err)); return; }

    let readyResolve, readyReject;
    const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") progress(m);
      else if (m.type === "ready") readyResolve(m);
      else if (m.type === "error" && m.stage === "init") readyReject(new Error(m.message));
      else if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        m.type === "error" ? p.reject(new Error(m.message)) : p.resolve(m);
      }
    };
    worker.onerror = (e) => readyReject(new Error(e.message || "worker error"));
    worker.postMessage({ type: "init", base: BASE, pyodide_cdn: config.pyodide_cdn, seaborn: manifest.seaborn_bundle.path });

    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timed out starting Python")), START_TIMEOUT_MS));
    let info;
    try { info = await Promise.race([ready, timeout]); } catch (err) { fail(err.message); worker.terminate(); return; }

    const entry = manifest.entries.find((x) => x.id === config.hero);
    progress({ key: "render", label: "Rendering both charts", state: "start" });
    const results = {};
    try {
      for (const variant of ["before", "skill"]) {
        const v = entry.variants[variant];
        results[variant] = await call({ type: "render", entry: entry.id, variant, script: v.script, data: entry.data, data_as: entry.data_as });
      }
    } catch (err) { fail(`render failed: ${err.message}`); return; }
    progress({ key: "render", label: "Rendering both charts", state: "done", ms: results.before.total_ms + results.skill.total_ms });

    for (const variant of ["before", "skill"]) {
      const r = results[variant];
      const img = $(`img-${variant}`);
      img.src = URL.createObjectURL(new Blob([r.png], { type: "image/png" }));
      img.alt = (variant === "before" ? "Before, plain matplotlib: " : "With the skill: ") + r.alt;
      badge(variant, r.counts, r.issues);
    }
    hideLoader();
    const py = info.versions.python;
    $("timing").textContent =
      `Both halves were just drawn live, in your browser, by CPython ${py} running in WebAssembly ` +
      `(Pyodide ${info.pyodide}, matplotlib ${info.versions.matplotlib}): ${results.before.ms} ms + ${results.skill.ms} ms, ` +
      `then checked in ${results.before.inspect_ms + results.skill.inspect_ms} ms. Nothing was sent to a server.`;
    $("live-chip").hidden = false;
    setStatus("Live ✓", true);
    document.documentElement.dataset.live = "1";
    window.__demo = { results: { before: { counts: results.before.counts, size_px: results.before.size_px }, skill: { counts: results.skill.counts, size_px: results.skill.size_px } }, versions: info.versions, pyodide: info.pyodide, probe: (url) => call({ type: "probe", url }),
      // R7 probe (browser gate): how fast does a fresh worker start from the HTTP cache?
      restartProbe: async () => {
        const t0 = performance.now();
        const w = await makeWorker();
        await new Promise((res, rej) => {
          w.onmessage = (e) => { if (e.data.type === "ready") res(); else if (e.data.type === "error") rej(new Error(e.data.message)); };
          w.postMessage({ type: "init", base: BASE, pyodide_cdn: config.pyodide_cdn, seaborn: manifest.seaborn_bundle.path });
        });
        w.terminate();
        return Math.round(performance.now() - t0);
      } };
  }

  // D4: automatic on desktop; a button on Save-Data or narrow screens.
  const saveData = navigator.connection && navigator.connection.saveData;
  if (saveData || narrow.matches) {
    $("start").hidden = false;
    $("start-btn").addEventListener("click", goLive, { once: true });
  } else {
    goLive();
  }
})();
