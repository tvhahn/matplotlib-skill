// Commented source: demo/src/js/atlas.js in the matplotlib-skill repository.
"use strict";

(() => {
  const P = window.Playground;
  const $ = (id) => document.getElementById(id);
  const section = $("playground");
  if (!P || !section) return;
  const strip = $("pg-pattern");
  const wrap = section.querySelector(".strip-wrap");
  const radios = [...section.querySelectorAll('.shelf input[name="shelf"]')];
  const out = $("out");
  const matte = out.querySelector(".pg-matte");
  const outImg = $("out-img");
  const form = section.querySelector(".pg-form");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const config = JSON.parse($("config").textContent);
  const smooth = () => (reduceMotion.matches ? "auto" : "smooth");

  const thumbOf = (g) => [...strip.querySelectorAll(".thumb")].find((t) => t.dataset.group === g) || null;
  const isPlate = (rec) => !!rec && rec.kind === "plate";
  const shelfOf = (rec) => {
    if (rec && rec.kind) return rec.kind === "plate" ? "atlas" : "everyday";
    const t = rec && thumbOf(rec.id);
    return t ? t.dataset.shelf : "everyday";
  };
  const shown = (t) => t.dataset.shelf === section.dataset.shelf;

  function ends() {
    const max = strip.scrollWidth - strip.clientWidth;
    wrap.classList.toggle("can-l", strip.scrollLeft > 2);
    wrap.classList.toggle("can-r", strip.scrollLeft < max - 2);
  }
  strip.addEventListener("scroll", ends, { passive: true });
  window.addEventListener("resize", ends, { passive: true });
  for (const [sel, dir] of [[".strip-prev", -1], [".strip-next", 1]]) {
    wrap.querySelector(sel).addEventListener("click", () => {
      strip.scrollBy({ left: dir * Math.max(120, strip.clientWidth * 0.8), behavior: smooth() });
    });
  }
  function revealOpen() {
    const on = [...strip.querySelectorAll('.thumb[aria-pressed="true"]')].find(shown);
    if (!on) { strip.scrollLeft = 0; ends(); return; }
    const s = strip.getBoundingClientRect(), r = on.getBoundingClientRect();
    if (r.left < s.left + 48 || r.right > s.right - 48) strip.scrollLeft += r.left - s.left - 48;
    ends();
  }

  const lastOpen = { atlas: null, everyday: null };
  lastOpen[section.dataset.shelf] = config.hero;
  if (!lastOpen.everyday && config.everyday) lastOpen.everyday = config.everyday;
  let pressed = false; // the visitor pressed a shelf
  function setShelf(name, how) {
    for (const r of radios) r.checked = r.value === name;
    if (section.dataset.shelf === name) return;
    section.dataset.shelf = name;
    revealOpen();
    if (how === "moved" && !reduceMotion.matches) {
      const opt = radios.find((r) => r.value === name).closest(".shelf-opt");
      opt.classList.remove("moved");
      void opt.offsetWidth; // restart the glow
      opt.classList.add("moved");
      setTimeout(() => opt.classList.remove("moved"), 1500);
    }
  }
  for (const r of radios) {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      pressed = true;
      setShelf(r.value, "user");
      const id = lastOpen[r.value];
      if (id) P.selectEntry(id);
      else {
        const first = [...strip.querySelectorAll(".thumb")].find(shown);
        if (first) first.click(); // app.js opens the group's first chart
      }
    });
  }

  const fullDlg = section.querySelector(".pg-full");
  function setGround(g1, g2) {
    for (const el of [matte, fullDlg]) {
      el.style.setProperty("--g1", g1);
      el.style.setProperty("--g2", g2 || g1);
    }
    bands();
  }
  function edges(host, img) {
    const h = host.getBoundingClientRect(), b = img.getBoundingClientRect();
    const nw = img.naturalWidth || Number(img.getAttribute("width")) || 0;
    const nh = img.naturalHeight || Number(img.getAttribute("height")) || 0;
    if (!h.height || !b.width || !b.height || !nw || !nh) return null;
    const ph = Math.min(b.height, b.width * nh / nw);
    const top = b.top + (b.height - ph) / 2 - h.top;
    const pct = (v) => `${Math.max(0, Math.min(100, (v / h.height) * 100)).toFixed(3)}%`;
    return [pct(top), pct(top + ph)];
  }
  function bands() {
    const m = out.dataset.kind === "plate" ? edges(matte, outImg) : null;
    matte.style.setProperty("--gt", m ? m[0] : "0%");
    matte.style.setProperty("--gb", m ? m[1] : "100%");
    if (!fullDlg.open) return;
    const f = !fimgZoomed() ? edges(fullDlg, fullDlg.querySelector(".full-img")) : null;
    fullDlg.style.setProperty("--gt", f ? f[0] : "0%");
    fullDlg.style.setProperty("--gb", f ? f[1] : "100%");
  }
  let fimgZoomed = () => false; // set by the full view below
  new ResizeObserver(() => bands()).observe(matte);
  outImg.addEventListener("load", bands);
  const canvas = document.createElement("canvas");
  canvas.width = 8; canvas.height = 2;
  const ctx2d = canvas.getContext("2d", { willReadFrequently: true });
  const edge = (d, row) => {
    const px = [...Array(8).keys()].map((x) => [0, 1, 2].map((c) => d[(row * 8 + x) * 4 + c]));
    const mean = [0, 1, 2].map((c) => px.reduce((s, p) => s + p[c], 0) / 8);
    const spread = Math.max(...[0, 1, 2].map((c) => Math.sqrt(px.reduce((s, p) => s + (p[c] - mean[c]) ** 2, 0) / 8)));
    return spread > 12 ? null : "#" + mean.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  };
  let sampleSeq = 0;
  async function sample(src) {
    const seq = ++sampleSeq;
    const im = new Image();
    im.src = src;
    try { await im.decode(); } catch { return; }
    if (seq !== sampleSeq || !im.naturalWidth) return;
    const w = im.naturalWidth, h = im.naturalHeight, band = Math.max(1, Math.round(h * 0.004));
    try {
      ctx2d.clearRect(0, 0, 8, 2);
      ctx2d.drawImage(im, 0, 0, w, band, 0, 0, 8, 1);
      ctx2d.drawImage(im, 0, h - band, w, band, 0, 1, 8, 1);
      const d = ctx2d.getImageData(0, 0, 8, 2).data;
      const top = edge(d, 0), bottom = edge(d, 1);
      if (top || bottom) setGround(top || bottom, bottom || top);
      else setGround("#0e151d");
    } catch { /* a picture the canvas may not read: keep the manifest's ground */ }
  }
  const gone = matte.querySelector(".out-gone");
  outImg.addEventListener("error", () => {
    out.classList.add("missing");
    gone.textContent = navigator.onLine ? "The picture did not load." : "Not saved for offline.";
    gone.hidden = false;
    if (!navigator.onLine) $("run-state").textContent = "Offline: this chart's picture is not on this device yet.";
  });
  outImg.addEventListener("load", () => { out.classList.remove("missing"); gone.hidden = true; });
  new MutationObserver(() => {
    const src = outImg.getAttribute("src");
    if (src) sample(src);
    if (fullDlg.open) showFull();
  }).observe(outImg, { attributes: true, attributeFilter: ["src"] });

  const fullName = section.querySelector(".full-name");
  const fullUse = section.querySelector(".full-use");
  const use = section.querySelector(".pg-use");
  let runBtn = null, estEl = null;
  function applyEntry(rec) {
    const plate = isPlate(rec);
    out.dataset.kind = plate ? "plate" : "pattern";
    const g = rec.ground || ["#ffffff"]; // a plate's, from the build; the patterns draw on white
    setGround(g[0], g[1]);
    if (outImg.getAttribute("src")) sample(outImg.getAttribute("src")); // a kept live draw's own
    form.textContent = plate ? rec.form || rec.label || "" : "";
    form.title = form.textContent;
    form.hidden = !plate;
    fullName.textContent = plate ? rec.form || rec.label || "" : rec.label || "";
    fullUse.textContent = plate && rec.use_when ? `Use when: ${rec.use_when}` : "";
    use.textContent = fullUse.textContent;
    use.title = fullUse.textContent;
    use.hidden = !use.textContent;
    if (use.classList.contains("use-short")) { use.classList.remove("use-short"); use.style.removeProperty("margin-bottom"); shortUse(); }
    runBtn = runBtn || $("run");
    if (plate && rec.live === "run" && rec.draw_ms) {
      if (!estEl) { estEl = document.createElement("span"); estEl.className = "run-est"; }
      estEl.textContent = `${Math.ceil(rec.draw_ms / 5000) * 5} s`;
      if (!estEl.isConnected) runBtn.append(estEl);
      runBtn.dataset.est = estEl.textContent;
    } else if (estEl) { estEl.remove(); delete runBtn.dataset.est; }
  }
  P.on("entry", ({ id, rec, first }) => {
    const shelf = shelfOf(rec);
    lastOpen[shelf] = id;
    if (section.dataset.shelf !== shelf && !(first && pressed)) setShelf(shelf, "moved");
    applyEntry(rec);
  });
  out.dataset.kind = section.dataset.shelf === "atlas" ? "plate" : "pattern";
  {
    const g = (out.dataset.ground || "").split(" ").filter(Boolean);
    if (g.length) setGround(g[0], g[1]);
  }

  const fimg = fullDlg.querySelector(".full-img");
  const scroller = fullDlg.querySelector(".full-scroll");
  const zoomBtn = fullDlg.querySelector(".full-zoom");
  const closeBtn = fullDlg.querySelector(".full-close");
  const openBtn = section.querySelector(".full-open");
  let returnTo = null;
  let zoomed = false;
  fimgZoomed = () => zoomed;
  function showFull() {
    fimg.src = outImg.currentSrc || outImg.src;
    fimg.alt = outImg.alt;
    fimg.decode().then(() => { if (zoomed) sizeZoom(); bands(); }).catch(() => {});
  }
  function sizeZoom() {
    const vw = scroller.clientWidth, vh = scroller.clientHeight;
    const nw = fimg.naturalWidth || 1, nh = fimg.naturalHeight || 1;
    const fitW = Math.min(vw, vh * nw / nh);
    const w = nw > fitW * 1.3 ? nw : fitW * 2;
    scroller.style.setProperty("--nat-w", `${Math.round(w)}px`);
  }
  function setZoom(on, at) {
    const r0 = fimg.getBoundingClientRect();
    const fx = at && r0.width ? (at.x - r0.left) / r0.width : 0.5;
    const fy = at && r0.height ? (at.y - r0.top) / r0.height : 0.5;
    zoomed = on;
    if (on) sizeZoom();
    scroller.classList.toggle("actual", on);
    bands();
    zoomBtn.setAttribute("aria-pressed", String(on));
    zoomBtn.setAttribute("aria-label", on ? "Fit to screen" : "Zoom in");
    zoomBtn.title = on ? "Fit to screen" : "Zoom in";
    if (!on) return;
    const s = scroller.getBoundingClientRect();
    const r = fimg.getBoundingClientRect();
    const ax = at ? at.x : s.left + s.width / 2, ay = at ? at.y : s.top + s.height / 2;
    scroller.scrollLeft += r.left + fx * r.width - ax;
    scroller.scrollTop += r.top + fy * r.height - ay;
  }
  function openFull() {
    if (fullDlg.open || document.querySelector(".proof-dlg[open]")) return;
    returnTo = document.activeElement && document.activeElement !== document.body ? document.activeElement : openBtn;
    showFull();
    setZoom(false);
    fullDlg.showModal();
    bands();
    document.documentElement.classList.add("pg-full-open");
    scroller.focus({ preventScroll: true });
  }
  openBtn.addEventListener("click", openFull);
  matte.addEventListener("click", (e) => { if (e.target === outImg) openFull(); });
  closeBtn.addEventListener("click", () => fullDlg.close());
  zoomBtn.addEventListener("click", () => setZoom(!zoomed));
  fullDlg.addEventListener("close", () => {
    document.documentElement.classList.remove("pg-full-open");
    zoomed = false;
    scroller.classList.remove("actual");
    if (returnTo && returnTo.isConnected) returnTo.focus({ preventScroll: true });
    returnTo = null;
  });
  let drag = null;
  scroller.addEventListener("dragstart", (e) => e.preventDefault());
  scroller.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !zoomed) return;
    drag = { x: e.clientX, y: e.clientY, l: scroller.scrollLeft, t: scroller.scrollTop, moved: false };
    scroller.setPointerCapture(e.pointerId);
  });
  scroller.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    scroller.classList.add("panning");
    scroller.scrollLeft = drag.l - dx;
    scroller.scrollTop = drag.t - dy;
  });
  const endDrag = () => { scroller.classList.remove("panning"); setTimeout(() => { drag = null; }, 0); };
  scroller.addEventListener("pointerup", endDrag);
  scroller.addEventListener("pointercancel", endDrag);
  scroller.addEventListener("click", (e) => {
    if (drag && drag.moved) return;
    setZoom(!zoomed, { x: e.clientX, y: e.clientY });
  });
  window.addEventListener("resize", () => { if (fullDlg.open && zoomed) sizeZoom(); if (fullDlg.open) bands(); }, { passive: true });

  const bar = matte.querySelector(".draw-bar");
  const runState = $("run-state");
  const loadedNeeds = new Set();
  const SCIPY_MS = 8000; // the first draw of a plate that needs scipy loads it first
  const draw = { on: false, t0: 0, est: 0, ticker: null };
  const paint = (p) => bar.style.setProperty("--p", p.toFixed(4));
  const share = (t, est) => (t <= est ? 1 - Math.exp(-1.6 * t / est) : 1 - (1 - Math.exp(-1.6)) * est / t);
  function tick() {
    const t = performance.now() - draw.t0;
    paint(share(t, draw.est));
  }
  function startDraw() {
    const rec = P.entry();
    if (!rec || !rec.draw_ms || rec.draw_ms < 1500) return;
    runBtn = runBtn || $("run");
    const needs = (rec.needs || []).filter((n) => !loadedNeeds.has(n));
    Object.assign(draw, { on: true, t0: performance.now(), est: rec.draw_ms + (needs.length ? SCIPY_MS : 0), entry: rec.id });
    out.classList.add("drawing");
    paint(0);
    tick();
    clearInterval(draw.ticker);
    draw.ticker = setInterval(tick, 250);
  }
  function endDraw() {
    if (!draw.on) return;
    draw.on = false;
    clearInterval(draw.ticker);
    paint(1);
    out.classList.remove("drawing");
    setTimeout(() => { if (!draw.on) paint(0); }, 400);
  }
  new MutationObserver(() => {
    const running = runState.dataset.state === "running";
    if (running && !draw.on) startDraw();
    else if (!running && draw.on) endDraw();
  }).observe(runState, { attributes: true, attributeFilter: ["data-state"] });
  P.on("result", ({ entry }) => {
    const m = P.manifest();
    const rec = m && m.entries.find((e) => e.id === entry);
    for (const n of (rec && rec.needs) || []) loadedNeeds.add(n);
  });

  const oneColumn = window.matchMedia("(max-width: 899px)");
  new MutationObserver(() => {
    if (!oneColumn.matches || !out.classList.contains("running")) return;
    const r = matte.getBoundingClientRect();
    const top = parseFloat(getComputedStyle(matte).scrollMarginTop) || 0;
    if (r.top < top - 1 || r.bottom > window.innerHeight + 1) matte.scrollIntoView({ block: "start", behavior: smooth() });
  }).observe(out, { attributes: true, attributeFilter: ["class"] });

  const note = section.querySelector(".chip-note");
  const presetList = $("preset-list");
  function updateNote() {
    const chip = presetList.querySelector('.preset[aria-pressed="true"]');
    const st = runState.dataset.state || "";
    const show = !!(chip && chip.title) && /^(loading|running)$/.test(st) && !runState.classList.contains("hint");
    if (show) note.textContent = chip.title;
    note.hidden = !show;
    out.classList.toggle("py-loading", st === "loading");
    shortUse();
  }
  new MutationObserver(updateNote).observe(runState, { attributes: true, attributeFilter: ["data-state", "class"], childList: true, characterData: true, subtree: true });
  function shortUse() {
    const hint = runState.classList.contains("hint") || note.getClientRects().length > 0;
    const short = runState.dataset.state === "error" || hint;
    use.classList.toggle("use-off", hint && !oneColumn.matches);
    if (short === use.classList.contains("use-short")) return;
    if (!short) { use.classList.remove("use-short"); use.style.removeProperty("margin-bottom"); return; }
    const row = section.querySelector(".out-row");
    const y0 = row.getBoundingClientRect().top;
    use.classList.add("use-short");
    let m = Math.max(0, y0 - row.getBoundingClientRect().top);
    use.style.setProperty("margin-bottom", `${m}px`);
    m = Math.max(0, m + y0 - row.getBoundingClientRect().top);
    use.style.setProperty("margin-bottom", `${m}px`);
  }
  new MutationObserver(shortUse).observe(runState, { attributes: true, attributeFilter: ["data-state", "class"] });
  oneColumn.addEventListener("change", shortUse);
  new MutationObserver(updateNote).observe(presetList, { attributes: true, attributeFilter: ["aria-pressed"], subtree: true, childList: true });
  let runBar = null, barObs = null;
  function mirrorBar() {
    runBar = runBar || $("run").querySelector(".run-bar");
    if (!runBar || barObs) return;
    barObs = new MutationObserver(() => {
      if (!out.classList.contains("py-loading") || draw.on) return;
      paint(parseFloat(runBar.style.getPropertyValue("--p")) || 0);
    });
    barObs.observe(runBar, { attributes: true, attributeFilter: ["style"] });
  }
  P.on("progress", mirrorBar);
  mirrorBar();
  let chipAt = 0;
  presetList.addEventListener("click", (e) => { if (e.target.closest(".preset")) { chipAt = performance.now(); setTimeout(fitChip, 120); } });
  function fitChip() {
    if (!oneColumn.matches || performance.now() - chipAt > 3000) return;
    const margin = parseFloat(getComputedStyle(matte).scrollMarginTop) || 0;
    const room = window.innerHeight - margin - 8;
    const top = matte.getBoundingClientRect().top;
    const foot = (el) => (el.getClientRects().length ? el.getBoundingClientRect().bottom : -Infinity);
    const chips = foot(section.querySelector(".presets"));
    const feet = [Math.max(chips, foot(note), foot(runState)), Math.max(chips, foot(note)), chips];
    const bottom = feet.find((b) => b - top <= room) ?? chips;
    if (top >= margin - 1 && bottom <= window.innerHeight + 1) return;
    const dy = bottom - top <= room ? top - margin : bottom - (window.innerHeight - 8);
    window.scrollTo({ top: window.scrollY + dy, behavior: smooth() });
  }

  ends();
  window.addEventListener("load", () => { revealOpen(); }, { once: true });
})();
