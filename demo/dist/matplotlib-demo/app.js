// Commented source: demo/src/js/app.js in the matplotlib-skill repository.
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
  function approveBench() {
    const t = texts(), rec = entryRec();
    if (!t || !rec) return;
    const was = benchHeld();
    for (const f of benchFiles(rec)) clear(f, t[f]);
    if (was) emit("trust", { entry: state.entry });
    syncHold();
  }
  function syncHold() {
    if (!bootDone) return;
    if (benchHeld()) holdForRun();
    else if ($("run-state").dataset.state === "held") { restLine(); if (state.live) $("run").classList.remove("nudge"); }
  }
  function put(file, value, how = "none", from) {
    const t = texts();
    const prev = t ? t[file] : (file === "skill" ? editor.value : null);
    if (how === "shipped" || how === "visitor") clear(file, value);
    else if (how === "derived" && isCleared(file, from === undefined ? prev : from)) clear(file, value);
    if (t) t[file] = value;
  }
  let booted = null;      // boot(): the manifest and the first entry's code, loaded once
  let bootDone = false;   // boot() has resolved true

  const listeners = { result: new Set(), error: new Set(), entry: new Set(), live: new Set(), text: new Set(), progress: new Set(), trust: new Set() };
  function emit(event, detail) {
    for (const fn of listeners[event]) {
      try { fn(detail); } catch (err) { console.error(`Playground "${event}" listener:`, err); }
    }
  }
  const needs = (fn) => (...args) => boot().then((ok) => (ok ? fn(...args) : undefined));

  const status = $("status");
  const setStatus = (text) => { status.textContent = text; };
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
  const dataIsText = (rec) => !!rec && (isPlate(rec) ? rec.data_tab === "edit" : !isNpz(rec));
  const policy = (rec) => (isPlate(rec) && rec.live) || "type";
  const watchdog = (rec) => (rec && rec.watchdog_ms) || RUN_TIMEOUT_MS;
  const baseName = (p) => String(p || "").split("/").pop();
  const dataName = (rec = entryRec()) => baseName(rec ? rec.data_as : "data.csv") || "data.csv";
  const skillName = (rec = entryRec()) => (isPlate(rec) ? `${rec.id}.py` : "skill.py");
  const fileName = (script) => (script === "skill" ? skillName() : script === "before" ? "plain.py" : dataName());
  const playable = () => manifest.entries.filter((e) => e.playground !== false);
  const groupOf = (rec) => rec.group || baseName(rec.pattern_file || rec.pattern).replace(/\.md$/, "");

  const editor = window.DemoEditor.create({
    textarea: $("code"), hl: $("hl"), gutter: $("gutter"),
    onRun: () => { approveBench(); run({ reason: "run" }); },
    onChange: (e) => {
      const t = texts();
      if (!t && bootDone) return;
      if (!t) typedBeforeBoot = true;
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
  const startedShipped = $("code").value === $("code").defaultValue;
  let typedBeforeBoot = false;
  editor.set($("code").value, "python");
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
    const own = !!(t && o && rec && t.skill !== o.skill && !(rec.presets || []).some((p) => t.skill === applyEdits(o.skill, p.edits)));
    section.classList.toggle("code-own", own);
  }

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
  for (const b of section.querySelectorAll(".sw")) {
    b.addEventListener("click", needs(() => { showFile(b.dataset.file); }));
  }

  function countsText(c, own = ownBench()) {
    if (c.ERROR === 0 && c.STYLE === 0 && c.WARN === 0) return "✓ clean";
    const parts = [];
    if (c.ERROR) parts.push(`${c.ERROR} error${c.ERROR === 1 ? "" : "s"}`);
    if (c.STYLE) parts.push(`${c.STYLE} style`);
    if (c.WARN) parts.push(own ? `${c.WARN} warn` : `${c.WARN} note${c.WARN === 1 ? "" : "s"}`);
    return parts.join(" · ");
  }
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
  function prerender(rec, script) {
    const v = rec.variants[script];
    return v && v.prerender ? { src: v.prerender, size: v.size_px || [0, 0] } : null;
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ghost = document.createElement("img");
  ghost.className = "ghost"; ghost.alt = ""; ghost.hidden = true;
  ghost.setAttribute("aria-hidden", "true");
  $("out-img").after(ghost);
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
    const why = !behind ? "" : benchHeld() ? LINK_HELD : keptEdits.has(e) && !state.live ? KEPT : "";
    $("out-why").textContent = why;
    $("out-why").hidden = !why;
    if (!state.live && why === KEPT && /^(idle)$/.test($("run-state").dataset.state || "") && !chipHint) restLine();
  }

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
      isNpz(rec) || isPlate(rec) ? Promise.resolve(null) : get(rec.data),
    ]);
    if (isNpz(rec)) state.listings[rec.id] = npzListing(rec);
    state.originals[rec.id] = { skill, before, data };
    state.texts[rec.id] = { skill, before, data };
    clear("skill", skill); clear("before", before); clear("data", data);
  }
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

  function entryChrome(rec) {
    const before = hasBefore(rec);
    $("tab-before").hidden = !before;
    $("switch").hidden = !before;
    const sn = skillName(rec), name = document.createElement("span"), py = document.createElement("span");
    name.className = "tab-name"; name.textContent = sn.replace(/\.py$/, "");
    py.className = "tab-py"; py.textContent = ".py";
    $("tab-skill").replaceChildren(name, py);
    $("out-label").textContent = skillName(rec);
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
    await null;
    if (state.entry !== id) return true;
    if (opts.autoRun !== false && state.live && !res.skill && policy(rec) !== "run") await drawEntry(id);
    return true;
  }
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
    const halted = !!sched.inflight && sched.inflight.entry === state.entry && stopDraw("reset");
    state.texts[state.entry] = { ...o };
    for (const f of FILES) put(f, o[f], "shipped");
    chipHint = "";
    delete chipState[state.entry];
    if (!state.live) restLine();
    showFile(state.file);
    const rec = entryRec();
    if (state.file === "skill" && rec && rec.adapt_line > 1) editor.top(rec.adapt_line);
    updateDirty();
    syncHold();
    syncStale();
    for (const f of ["skill", "before", "data"]) emit("text", { entry: state.entry, file: f, value: o[f], source: "reset" });
    keptEdits.delete(state.entry);
    if (state.live && !halted) run({ script: currentScript(), reason: "reset" });
  }));

  async function originalsOf(id) {
    const rec = entryRec(id);
    if (!rec) return null;
    await loadTexts(rec);
    await ensureData(rec).catch(() => {});
    return { ...state.originals[rec.id] };
  }

  const FILES = ["skill", "before", "data"];
  const currentScript = () => (state.file === "data" ? state.script : state.file);
  function getText(file) {
    const t = texts();
    if (!t) return file === state.file || (!bootDone && file === "skill") ? editor.value : null;
    return t[file];
  }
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
    const how = opts.origin || (opts.source === "edit" || opts.source === "scrub" ? "derived" : "none");
    put(file, value, how, opts.from);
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
    if (isPlate(entryRec())) { download(`${state.entry}.py`, new Blob([t.skill], { type: "text/x-python" })); return; }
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

  let worker = null;
  let info = null;
  let nextId = 1;
  const pending = new Map();

  async function makeWorker() {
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
    const held = () => { const err = new Error("held: code from a link waits for Run"); err.held = true; return err; };
    const post = (msg, ms) => {
      if (!isCleared(msg.variant === "before" ? "before" : "skill", msg.code) || !isCleared("data", msg.data_text)) throw held();
      const key = `${msg.code}\u0000${state.texts[rec.id].data}`;
      return call(msg, ms).then((r) => Object.assign(r, { key }));
    };
    if (isUntrusted(rec.id)) throw held();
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

  const sched = { inflight: null, queue: [] };
  const LOUD = new Set(["run", "api", "preset", "reset", "entry", "live", "run-start"]);
  const DRAWS_RUN_PLATE = new Set(["run", "preset", "run-start"]);
  let runAsked = null; // the entry a Run or preset asked to draw while Python loaded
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
    if (reason === "type" && lastRunKey[`${state.entry}/${script}`] === runKey(script)) {
      return Promise.resolve({ superseded: true });
    }
    return new Promise((resolve) => {
      const item = { opts: { ...opts, script, reason }, entry: state.entry, resolve };
      sched.queue = sched.queue.filter((q) => {
        if (q.entry !== item.entry || q.opts.script !== script) return true;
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
  const newerQueued = (entry, script) => sched.queue.some((q) => q.entry === entry && q.opts.script === script);

  async function runOnce(opts) {
    const script = opts.script;
    const entry = state.entry;
    const loud = LOUD.has(opts.reason) && !opts.quiet;
    const quiet = QUIET.has(opts.reason);
    const fast = !!opts.fast;
    if (!fast) lastRunKey[`${entry}/${script}`] = runKey(script);
    const drawnKey = runKey(script);
    $("out").classList.toggle("running", loud);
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
          ? { message: "Offline: this chart's files are not on this device yet. Open it once while online.", traceback: "", line: null }
          : { message: `The worker failed: ${err.message}`, traceback: "", line: null };
      const onView = entry === state.entry;
      if (onView) showError(script, error);
      emit("error", { entry, script, reason: opts.reason, quiet: !onView, error });
      if (err.timeout) {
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
    if ((!opts.quiet && loud) || (!offView && /^Error in /.test(status.textContent))) setStatus(`${fileName(script)} ran. Checker: ${countsText(counts)}.`);
    if (rec && checked) window.__demo.last = { entry, script, counts, size_px: r.size_px };
    const result = { entry, script, reason: opts.reason, checked, counts, issues, size_px: r.size_px, ms: r.ms, url };
    emit("result", result);
    return { ok: true, result };
  }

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
    $("timing").classList.add("on-error");
    $("out").classList.remove("behind");
    $("timing").classList.remove("behind");
    $("out").classList.add("stale");
    const line = errorLine(script, err);
    const claim = /^The plate checks its claims: (.*?)( \(line \d+\))?\.$/.exec(line);
    $("out-msg").textContent = claim ? `Claim check: ${claim[1]}.` : line.replace(/ \(line \d+\)(\.?)$/, "$1");
    $("out-msg").hidden = false;
    const badge = $("check-count");
    badge.textContent = "";
    badge.classList.remove("clean", "dirty", "warned", "noted");
    $("issues").hidden = true;
    $("run-error").hidden = false;
    $("err-head").textContent = err.line ? `${err.message} (line ${err.line} of ${fileName(script)})` : err.message;
    $("err-tb").textContent = err.traceback || "";
    $("err-tb").hidden = !err.traceback;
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
        syncStale();
        runState("Stopped.", "stopped"); setStatus("Stopped."); return;
      }
      if (policy(rec) !== "run") await drawEntry(entry);
      else runState("", "ready");
    });
    return true;
  }
  const STOP_GRACE_MS = 600;
  $("run").addEventListener("click", () => {
    if (stoppable() && sched.inflight.entry === state.entry) {
      if (performance.now() - sched.inflight.t0 >= STOP_GRACE_MS) stopDraw("stop");
      return;
    }
    approveBench();
    run({ reason: "run" });
  });

  const PY_MB = 28;
  const KEPT = "Your edits are kept: Run draws them.";
  function restLine() {
    if (state.live) runState("", "ready");
    else if (keptEdits.has(state.entry) && $("out").classList.contains("behind")) runState(KEPT, "idle");
    else runState(onDemandEdit ? `Pointing at the code loads Python · ${PY_MB} MB` : `Run loads Python · ${PY_MB} MB`, "idle");
  }

  window.__demo = { results: {} };
  let livePromise = null;
  let onDemandEdit = false;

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
    const entry = state.entry;
    const keep = state.file;
    const asked = runAsked === entry;
    runAsked = null;
    await run({ script: "skill", quiet: keep !== "skill", keepMarks: true, reason: asked && policy(entryRec()) === "run" ? "run-start" : "live" });
    if (state.entry === entry && beforeShown(entry)) await run({ script: "before", quiet: true, reason: "live" });
    if (!/^(error|pending|restarted|held)$/.test($("run-state").dataset.state || "")) runState("", "ready");
    setStatus("Live ✓"); // after the first draws, which announce their own results
    const res = state.results[entry] || {}; // the entry the live start drew
    window.__demo = Object.assign(window.__demo, {
      results: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { counts: v.counts, size_px: v.size_px }])),
      versions: info.versions, pyodide: info.pyodide,
      probe: (url) => call({ type: "probe", url }),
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
    if ($("code").value !== state.texts[rec.id].skill) put("skill", $("code").value, startedShipped && typedBeforeBoot ? "visitor" : "none");
    updateDirty();
    bootDone = true;
    syncHold();
    emit("entry", { id: rec.id, rec, first: true }); // the chart the page opened on
    return true;
  }

  const drawnNow = () => {
    const e = state.entry, s = state.script, t = texts();
    return !!(state.live && t && state.results[e] && state.results[e][s] && !errorOn
      && lastDrawn[`${e}/${s}`] === textsKey(t, s));
  };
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
    $("run").disabled = false;
    const saveData = navigator.connection && navigator.connection.saveData;
    const reducedData = window.matchMedia("(prefers-reduced-data: reduce)").matches;
    const handheld = window.matchMedia("(max-width: 599px), (hover: none) and (pointer: coarse)").matches;
    onDemandEdit = !(saveData || reducedData || handheld);
    restLine();
  }
})();
