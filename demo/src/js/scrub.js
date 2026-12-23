// Scrub the code: the editor's literals are handles you can play with, and the chart
// follows (window.Playground runs are latest-wins, so only one render is in flight; the
// frames skip the skill's checker, and letting go runs it once on the final value).
//
//   numbers   drag left or right (a mouse or pen; touch keeps scrolling). One step per
//             STEP_PX: 1 for an int, one unit of the last decimal place for a float
//             (about 1% of the value for a float with more than 3 decimals);
//             Shift is 10x, Alt is 0.1x. Escape during a drag restores the value.
//   colours   "#4575b4", "dimgrey": a swatch under the string; its chip opens the
//             native colour picker.
//   palettes  the skill's named palettes (manifest.playground.palettes, from
//             style-reference.md): a gradient under the name; its chip opens a popover.
//   booleans  True/False: the chip toggles.
//   keyboard  with the caret on a handle: Alt+Up/Down steps a number (Shift 10x),
//             toggles a boolean or moves to the next palette; Alt+Enter opens the
//             colour picker or the palette popover, or toggles a boolean.
//   bounds    a plate's manifest `clamp` ({NAME: [lo, hi]}, catalog plates.<slug>.clamp)
//             stops a drag or a step of NAME's number at lo and hi. The number belongs
//             to NAME when its line is "NAME = 1.2" or "A, NAME = 3, 1.2" at column 0
//             (CLAMP_LINE, the same pattern as buildlib/plates.py; one literal per name).
//             Bounds widen to take in the value the drag started from, so a value typed
//             outside them never jumps; past a bound the drag rebases, so the way back
//             starts at once. Only the plate's own code tab; typing is never bounded.
//
// Hit testing never fights ordinary editing. The textarea gets every pointer event; the
// highlight layer under it is only measured (DemoEditor.handleAt maps a point to the
// handle span on that row). A press on a number does nothing until the pointer has moved
// SLOP_PX: a mostly horizontal move starts a scrub, anything else is left to the browser
// (a plain click places the caret, a drag selects, a double-click selects the word).
// While scrubbing, the editor paints the new value as a preview and the textarea keeps
// the old text; letting go commits it with one undoable edit (execCommand insertText),
// so Ctrl+Z restores the code from before the drag. Strings, f-strings and comments are
// tokenized whole, so the numbers inside them are never handles.
"use strict";

(() => {
  const P = window.Playground;
  if (!P) return;
  const ed = P.editor;
  const $ = (id) => document.getElementById(id);
  const ta = $("code");
  const tip = $("scrub-tip");
  const chip = $("scrub-chip");
  const colorInput = $("scrub-color");
  const pop = $("pal-pop");
  const root = document.documentElement;
  const STEP_PX = 5;
  const SLOP_PX = 3;

  // ---------------------------------------------------------------- palettes
  // The palette list is in the manifest; it loads (no Python) when the editor is first
  // approached, and the palette names get their gradient then.
  let palettes = [];
  let palettesAsked = false;
  function loadPalettes() {
    if (palettesAsked) return;
    palettesAsked = true;
    P.ready().then((ok) => {
      const m = ok && P.manifest();
      palettes = (m && m.playground && m.playground.palettes) || [];
      ed.setPalettes(Object.fromEntries(palettes.map((p) => [p.name, { colors: p.colors, cmap: p.cmap }])));
      caretChip();
    });
  }
  ta.addEventListener("pointerenter", loadPalettes);
  ta.addEventListener("focus", loadPalettes);
  P.on("entry", loadPalettes); // the manifest is here anyway
  P.on("live", loadPalettes);

  // ---------------------------------------------------------------- numbers
  // A long float (data such as 15.463917525773196) steps by about 1% of its size, not by
  // its last digit, so a drag visibly moves it.
  function numInfo(text) {
    const body = text.replace(/^-/, "");
    const dot = body.indexOf(".");
    const value = parseFloat(text);
    let dec = dot < 0 ? 0 : body.length - dot - 1;
    if (dec > 3 && value !== 0) dec = Math.min(dec, Math.max(1, 2 - Math.floor(Math.log10(Math.abs(value)))));
    return { value, dec, isFloat: dot >= 0 };
  }
  function formatNum(v, dec, isFloat) {
    if (!isFloat) return String(Math.round(v));
    let s = v.toFixed(dec);
    if (dec === 0) s += ".";
    if (/^-0\.?0*$/.test(s)) s = s.slice(1); // no "-0.0"
    return s;
  }
  // Step and decimals for a literal under the modifier keys.
  function stepFor(info, e) {
    let dec = info.dec;
    let isFloat = info.isFloat;
    let step = isFloat && dec > 0 ? 10 ** -dec : 1;
    if (e.shiftKey) step *= 10;
    if (e.altKey) {
      step /= 10;
      dec += 1;
      isFloat = true;
    }
    return { step, dec: Math.max(dec, 0), isFloat };
  }
  const lineOf = (text, pos) => text.slice(0, pos).split("\n").length;

  // Bounds (the header's "bounds"): the constant a number handle sets, read off its line.
  const NUM = String.raw`-?(?:\d+(?:\.\d*)?|\.\d+)`;
  const CLAMP_LINE = new RegExp(String.raw`^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*=\s*\(?\s*(${NUM}(?:\s*,\s*${NUM})*)\s*,?\s*\)?\s*(?:#.*)?$`);
  function constantOf(text, h) {
    const ls = text.lastIndexOf("\n", h.start - 1) + 1;
    let le = text.indexOf("\n", h.start);
    if (le < 0) le = text.length;
    const line = text.slice(ls, le);
    const m = CLAMP_LINE.exec(line);
    if (!m) return null;
    const names = m[1].split(",").map((s) => s.trim());
    const at = line.indexOf(m[2], line.indexOf("=", m[1].length)); // the literals, not the comment
    const starts = [];
    const re = new RegExp(NUM, "g");
    for (let n; (n = re.exec(m[2])); ) starts.push(at + n.index);
    const k = starts.indexOf(h.start - ls);
    return starts.length === names.length && k >= 0 ? names[k] : null;
  }
  // [lo, hi] for a constant on the open plate's code tab (null: unbounded), widened to
  // take in v0, the value the scrub started from. Read each time: the manifest may load
  // after the drag began.
  function boundsOf(name, v0) {
    const c = name && P.file() === "skill" && P.entry().clamp;
    const b = c && c[name];
    return b ? [Math.min(b[0], v0), Math.max(b[1], v0)] : null;
  }
  const clampTo = (v, b) => (b ? Math.min(Math.max(v, b[0]), b[1]) : v);

  // ---------------------------------------------------------------- previews
  // A scrub or a pick previews: the editor paints the new token, Playground holds the new
  // text and redraws, the textarea keeps the old text until commit() or cancel().
  let pv = null; // { file, start, end, orig, text, line }
  function beginPreview(h) {
    if (pv) finishPreview();
    const orig = ta.value;
    pv = { file: P.file(), start: h.start, end: h.end, orig, text: orig.slice(h.start, h.end), line: lineOf(orig, h.start), kind: h.kind };
    return pv; // Python starts with the first new value (previewTo runs it), not on opening a picker
  }
  function previewTo(text) {
    if (!pv || text === pv.text) return;
    pv.text = text;
    const full = pv.orig.slice(0, pv.start) + text + pv.orig.slice(pv.end);
    ed.setHot(pv.start, "live");
    P.setText(pv.file, full, { preview: true, run: true, fast: true, reason: "scrub", source: "scrub", mark: [pv.line] });
  }
  // Commit the previewed token as one undoable edit (or drop it when unchanged).
  function finishPreview() {
    const p = pv;
    pv = null;
    ed.setHot(null);
    if (!p) return;
    if (p.text === p.orig.slice(p.start, p.end) || ta.value !== p.orig || P.file() !== p.file) {
      if (ed.previewing) ed.preview(null);
      if (ta.value === p.orig && P.file() === p.file && P.text(p.file) !== p.orig) {
        P.setText(p.file, p.orig, { run: true, reason: "scrub", source: "scrub" });
      }
      return;
    }
    ed.commit(p.start, p.end, p.text);
    ed.mark([p.line], "changed");
    // The frames skipped the checker; this run checks the final value (and the commit's
    // own typing run is then skipped as the same text).
    P.run({ reason: "scrub", keepMarks: true });
  }
  function cancelPreview() {
    const p = pv;
    pv = null;
    ed.setHot(null);
    if (!p) return;
    ed.preview(null);
    if (P.file() === p.file) P.setText(p.file, p.orig, { run: true, reason: "scrub", source: "scrub" });
  }

  // ---------------------------------------------------------------- drag a number
  let press = null; // { x, y, h, id }
  let drag = null;  // { x0, info, base, mods, scroll }
  ta.addEventListener("pointerdown", (e) => {
    hideChip();
    if (pv && !drag) finishPreview();
    if (e.button !== 0 || e.pointerType === "touch" || ta.readOnly || e.ctrlKey || e.metaKey) return;
    // Not on the textarea's own scrollbars (long lines scroll sideways over the code).
    const box = ta.getBoundingClientRect();
    if (e.clientX - box.left - ta.clientLeft > ta.clientWidth || e.clientY - box.top - ta.clientTop > ta.clientHeight) return;
    const h = ed.handleAt(e.clientX, e.clientY);
    if (!h || h.kind !== "num") return;
    // A press inside a selection would start a text drag-and-drop; place the caret instead.
    if (ta.selectionStart !== ta.selectionEnd && ta.selectionStart <= h.end && h.start <= ta.selectionEnd) {
      ta.setSelectionRange(h.start, h.start);
    }
    press = { x: e.clientX, y: e.clientY, h, id: e.pointerId };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
  });
  function startDrag(e) {
    const h = press.h;
    beginPreview(h);
    const info = numInfo(h.text);
    drag = { x0: press.x, info, base: info.value, mods: `${e.shiftKey}${e.altKey}`, scroll: [ta.scrollTop, ta.scrollLeft], value: info.value,
      name: constantOf(pv.orig, h), v0: info.value };
    ta.classList.add("scrubbing");
    root.classList.add("pg-scrubbing");
    hideChip();
  }
  function onMove(e) {
    if (!press || e.pointerId !== press.id) return;
    if (!(e.buttons & 1)) { onUp(e); return; } // a pointerup we never saw
    if (drag && drag.cancelled) return;
    if (!drag) {
      const dx = e.clientX - press.x;
      const dy = e.clientY - press.y;
      if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return;
      if (Math.abs(dx) <= Math.abs(dy)) { release(); return; } // a selection: the browser's
      startDrag(e);
    }
    // A change of Shift or Alt rebases the drag where the pointer is, so the value never jumps.
    const mods = `${e.shiftKey}${e.altKey}`;
    if (mods !== drag.mods) {
      drag.base = drag.value;
      drag.x0 = e.clientX;
      drag.mods = mods;
      drag.info = { ...drag.info, value: drag.value };
    }
    const { step, dec, isFloat } = stepFor(drag.info, e);
    const steps = Math.round((e.clientX - drag.x0) / STEP_PX);
    const free = drag.base + steps * step;
    const value = clampTo(free, boundsOf(drag.name, drag.v0));
    if (value !== free) { drag.base = value; drag.x0 = e.clientX; } // at a bound: the way back starts here
    drag.value = value;
    const text = formatNum(value, dec, isFloat);
    // keep the decimals the literal grew to (Alt) for the rest of the drag
    if (isFloat && !drag.info.isFloat) drag.info = { ...drag.info, isFloat: true, dec };
    previewTo(text);
    showTip(e.clientX, text);
    e.preventDefault();
  }
  function onUp(e) {
    if (!press || e.pointerId !== press.id) return;
    const wasDrag = !!drag;
    const cancelled = !!(drag && drag.cancelled);
    const at = press.h.start;
    release();
    // After the browser has finished its own mouseup, so the caret it places stays ours.
    if (cancelled) setTimeout(() => ta.setSelectionRange(at, at), 0);
    else if (wasDrag) setTimeout(() => finishPreview(), 0);
  }
  function onCancel(e) {
    if (!press || e.pointerId !== press.id) return;
    const wasDrag = !!drag;
    release();
    if (wasDrag) cancelPreview();
  }
  function release() {
    press = null;
    drag = null;
    ta.classList.remove("scrubbing");
    root.classList.remove("pg-scrubbing");
    hideTip();
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onCancel, true);
  }
  ta.addEventListener("dragstart", (e) => { if (press) e.preventDefault(); });
  // The textarea must not auto-scroll under a scrub (the browser's selection drag would).
  ta.addEventListener("scroll", () => {
    if (drag) { ta.scrollTop = drag.scroll[0]; ta.scrollLeft = drag.scroll[1]; }
    hideChip();
  });
  // Escape cancels a drag and restores the value; it also closes the popover.
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (drag && !drag.cancelled) {
      // The button is still down: keep the drag (its selection stays invisible) but inert
      // until it is released, then put the caret back on the number.
      e.preventDefault();
      e.stopPropagation();
      drag.cancelled = true;
      hideTip();
      cancelPreview();
    }
  }, true);

  // ---------------------------------------------------------------- tooltip
  function showTip(x, text) {
    const sp = pv && ed.spanOf(ed.handles.find((h) => h.start === pv.start));
    const r = sp ? sp.getBoundingClientRect() : ta.getBoundingClientRect();
    tip.textContent = text;
    tip.hidden = false;
    tip.style.setProperty("left", `${Math.round(x)}px`);
    tip.style.setProperty("top", `${Math.round(r.top)}px`);
  }
  function hideTip() { tip.hidden = true; }

  // ---------------------------------------------------------------- hover
  ta.addEventListener("pointermove", (e) => {
    if (press || e.buttons) return;
    const h = ta.readOnly ? null : ed.handleAt(e.clientX, e.clientY);
    const num = !!h && h.kind === "num" && e.pointerType !== "touch";
    ta.classList.toggle("on-num", num);
    if (!pv) ed.setHot(h && (num || h.kind !== "num") ? h.start : null);
    if (h && h.kind !== "num") showChip(h, "hover");
    else if (chipState.via === "hover") hideChipSoon();
  });
  ta.addEventListener("pointerleave", () => {
    ta.classList.remove("on-num");
    if (!pv) ed.setHot(null);
    if (chipState.via === "hover") hideChipSoon();
  });

  // ---------------------------------------------------------------- the chip
  // A small button over a colour, palette or boolean: shown while the pointer is on the
  // token, or while the caret is in it (keyboard and touch). It acts on its handle.
  const chipState = { h: null, via: null, timer: null };
  function chipFor(h) {
    chip.replaceChildren();
    chip.className = `scrub-chip chip-${h.kind}`;
    if (h.kind === "color") {
      const sw = document.createElement("span");
      sw.className = "chip-sw";
      sw.style.setProperty("--sw", h.css);
      chip.append(sw);
      chip.setAttribute("aria-label", `Pick a colour for ${h.text}`);
    } else if (h.kind === "pal") {
      const bar = document.createElement("span");
      bar.className = "chip-bar";
      bar.style.setProperty("--pal", `linear-gradient(90deg, ${h.colors.join(", ")})`);
      chip.append(bar);
      chip.setAttribute("aria-label", `Pick a palette instead of ${h.text}`);
    } else {
      chip.textContent = h.text === "True" ? "False" : "True";
      chip.setAttribute("aria-label", `Change ${h.text} to ${chip.textContent}`);
    }
  }
  function showChip(h, via) {
    clearTimeout(chipState.timer);
    if (pv || !pop.hidden) return;
    const sp = ed.spanOf(h);
    if (!sp) return;
    if (!chipState.h || chipState.h.start !== h.start || chipState.h.text !== h.text || chipState.h.kind !== h.kind) chipFor(h);
    chipState.h = h;
    chipState.via = via;
    chip.hidden = false;
    const r = sp.getBoundingClientRect();
    const box = ta.getBoundingClientRect();
    const ch = chip.offsetHeight || 18;
    const above = r.top - ch - 3 >= box.top;
    chip.style.setProperty("left", `${Math.round(r.left)}px`);
    chip.style.setProperty("top", `${Math.round(above ? r.top - ch - 3 : r.bottom + 3)}px`);
  }
  function hideChip() {
    clearTimeout(chipState.timer);
    chip.hidden = true;
    chipState.h = null;
    chipState.via = null;
  }
  function hideChipSoon() {
    clearTimeout(chipState.timer);
    chipState.timer = setTimeout(() => { if (!chip.matches(":hover")) hideChip(); }, 280);
  }
  chip.addEventListener("pointerenter", () => clearTimeout(chipState.timer));
  chip.addEventListener("pointerleave", () => { if (chipState.via === "hover") hideChipSoon(); });
  chip.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the caret where it is
  chip.addEventListener("click", () => { if (chipState.h) act(chipState.h); });

  // The caret: a chip for the handle it is in (keyboard and touch reach the same actions).
  function caretChip() {
    if (document.activeElement !== ta || pv || press) return;
    const a = ta.selectionStart;
    const h = a === ta.selectionEnd ? ed.handleAtOffset(a) : null;
    if (h && h.kind !== "num") showChip(h, "caret");
    else if (chipState.via === "caret") hideChip();
  }
  document.addEventListener("selectionchange", caretChip);
  ta.addEventListener("blur", () => {
    setTimeout(() => {
      const f = document.activeElement;
      if (f !== chip && f !== colorInput && !pop.contains(f) && chipState.via === "caret") hideChip();
    }, 0);
  });
  // A scroll or resize (a phone's keyboard opening does both) moves the caret's chip and
  // the popover with their token, and hides a hover chip.
  function follow() {
    if (chipState.via === "caret") caretChip(); else hideChip();
    if (!pop.hidden) placePop();
  }
  window.addEventListener("resize", follow);
  window.addEventListener("scroll", follow, true);

  // ---------------------------------------------------------------- actions
  function act(h) {
    if (h.kind === "bool") toggle(h);
    else if (h.kind === "color") pickColour(h);
    else if (h.kind === "pal") openPop(h);
  }
  // A one-shot change (keyboard, boolean): commit at once and redraw now.
  function commitNow(h, text) {
    if (pv) finishPreview();
    const line = lineOf(ta.value, h.start);
    ed.commit(h.start, h.end, text);
    ed.mark([line], "changed");
    P.run({ reason: "scrub", keepMarks: true });
    const nh = ed.handleAtOffset(h.start);
    if (nh && chipState.h && nh.kind !== "num") showChip(nh, chipState.via || "caret");
  }
  function toggle(h) { commitNow(h, h.text === "True" ? "False" : "True"); }

  // Colours: the native picker, previewing while it moves, committed on "change".
  function hex6(css) {
    if (/^#[0-9a-f]{6}$/i.test(css)) return css.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(css)) return `#${css.slice(1).split("").map((c) => c + c).join("")}`.toLowerCase();
    if (/^#[0-9a-f]{8}$/i.test(css)) return css.slice(0, 7).toLowerCase();
    const v = window.DemoEditor.cssColor(css);
    return v && /^#[0-9a-f]{6}$/i.test(v) ? v : "#000000";
  }
  let picking = false;
  let alpha = ""; // an 8-digit hex keeps its alpha: the native picker has none
  function pickColour(h) {
    const sp = ed.spanOf(h);
    const r = (sp || chip).getBoundingClientRect();
    colorInput.style.setProperty("left", `${Math.round(r.left)}px`);
    colorInput.style.setProperty("top", `${Math.round(r.bottom)}px`);
    colorInput.value = hex6(h.css);
    alpha = /^#[0-9a-f]{8}$/i.test(h.text) ? h.text.slice(7) : "";
    beginPreview(h);
    picking = true;
    hideChip();
    try { colorInput.showPicker(); } catch { colorInput.click(); }
  }
  colorInput.addEventListener("input", () => { if (picking && pv) previewTo(colorInput.value + alpha); });
  colorInput.addEventListener("change", () => {
    if (!picking) return;
    picking = false;
    if (pv) previewTo(colorInput.value + alpha);
    finishPreview();
  });
  // A picker closed without "change" leaves a preview: settle it on the next touch of the
  // editor (or a key in it), before anything else happens there.
  const settle = () => { if (picking) { picking = false; finishPreview(); } };
  ta.addEventListener("pointerdown", settle, true);
  ta.addEventListener("keydown", settle, true);
  ta.addEventListener("focus", settle);

  // Palettes: a popover of the skill's palettes; pointing at one previews it.
  let popFor = null; // the handle the popover edits
  function palettesFor(h) {
    const before = ta.value.slice(Math.max(0, h.start - 40), h.start - 1);
    const cmapOnly = /cmap\s*=\s*$/.test(before);
    return palettes.filter((p) => !cmapOnly || p.cmap);
  }
  function openPop(h) {
    const list = palettesFor(h);
    if (!list.length) return;
    hideChip();
    popFor = h;
    beginPreview(h);
    pop.replaceChildren(...list.map((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pal-opt";
      b.dataset.name = p.name;
      b.title = p.use;
      b.setAttribute("aria-pressed", String(p.name === h.text));
      const name = document.createElement("span");
      name.className = "pal-name";
      name.textContent = p.name;
      const bar = document.createElement("span");
      bar.className = "pal-bar";
      bar.style.setProperty("--pal", `linear-gradient(90deg, ${p.colors.join(", ")})`);
      b.append(name, bar);
      return b;
    }));
    pop.hidden = false;
    placePop();
    const current = pop.querySelector('[aria-pressed="true"]') || pop.querySelector(".pal-opt");
    current.focus({ preventScroll: true });
  }
  // Under its token (over it when there is no room below), inside the window.
  function placePop() {
    const at = pv ? pv.start : popFor && popFor.start;
    const h = ed.handles.find((x) => x.start === at);
    const sp = h && ed.spanOf(h);
    const r = (sp || ta).getBoundingClientRect();
    const ph = pop.offsetHeight;
    const below = r.bottom + 4 + ph <= window.innerHeight;
    pop.style.setProperty("left", `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)))}px`);
    pop.style.setProperty("top", `${Math.round(below ? r.bottom + 4 : Math.max(8, r.top - ph - 4))}px`);
  }
  function closePop(revert) {
    if (pop.hidden) return;
    pop.hidden = true;
    popFor = null;
    if (revert) cancelPreview(); else finishPreview();
    ta.focus({ preventScroll: true });
  }
  pop.addEventListener("pointerover", (e) => {
    const b = e.target.closest(".pal-opt");
    if (b && pv) previewTo(b.dataset.name);
  });
  pop.addEventListener("focusin", (e) => {
    const b = e.target.closest(".pal-opt");
    if (b && pv) previewTo(b.dataset.name);
  });
  pop.addEventListener("pointerleave", () => {
    const f = pop.querySelector(".pal-opt:focus");
    if (pv) previewTo(f ? f.dataset.name : popFor.text);
  });
  pop.addEventListener("click", (e) => {
    const b = e.target.closest(".pal-opt");
    if (!b) return;
    previewTo(b.dataset.name);
    closePop(false);
  });
  pop.addEventListener("keydown", (e) => {
    const opts = [...pop.querySelectorAll(".pal-opt")];
    const k = opts.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      opts[(k + (e.key === "ArrowDown" ? 1 : opts.length - 1)) % opts.length].focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closePop(true);
    } else if (e.key === "Tab") {
      e.preventDefault();
      closePop(true);
    }
  });
  document.addEventListener("pointerdown", (e) => {
    if (!pop.hidden && !pop.contains(e.target)) closePop(true);
  }, true);

  // ---------------------------------------------------------------- keyboard
  ta.addEventListener("keydown", (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || ta.readOnly) return;
    const a = ta.selectionStart;
    const h = ed.handleAtOffset(a) || (ta.selectionEnd !== a ? ed.handleAtOffset(ta.selectionEnd) : null);
    if (!h) return;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const dir = e.key === "ArrowUp" ? 1 : -1;
      if (h.kind === "num") {
        const info = numInfo(h.text);
        const step = (info.isFloat && info.dec > 0 ? 10 ** -info.dec : 1) * (e.shiftKey ? 10 : 1);
        const b = boundsOf(constantOf(ta.value, h), info.value);
        const text = formatNum(clampTo(info.value + dir * step, b), info.dec, info.isFloat);
        if (text !== h.text) commitNow(h, text); // at a bound: nothing to change
      } else if (h.kind === "bool") toggle(h);
      else if (h.kind === "pal") {
        const list = palettesFor(h);
        const k = list.findIndex((p) => p.name === h.text);
        if (list.length) commitNow(h, list[(k + dir + list.length) % list.length].name);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      act(h);
    }
  });
})();
