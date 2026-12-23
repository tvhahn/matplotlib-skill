// The bench for the atlas, through window.Playground and the static markup only.
//   shelves  section#playground[data-shelf] is "atlas" (plates) or "everyday" (patterns);
//            CSS shows that shelf's thumbnails (all without JS). The switch (.shelf) is a
//            radio group; picking a shelf opens the chart last open there, else its first.
//            The shelf follows the open chart (a link, a kept session, your CSV): the
//            moved-to name glows once (.moved; not under reduced motion).
//   strip    ends fade where it scrolls (.can-l / .can-r); arrows there on pointer
//            screens. share.js owns its keys, within the shown shelf.
//   panel    #out[data-kind] "plate" or "pattern". Its ground (--g1 top, --g2 bottom)
//            comes from the manifest's `ground` (#out[data-ground] for the first chart),
//            then from each picture shown (a live draw's own facecolor).
//   name     .pg-form names the open plate; the full view's bar adds its "Use when".
//   full     a modal <dialog> on the figure's ground: the "Full size" button or a click
//            on the figure; Escape or close returns focus. A click, a tap or the zoom
//            button shows the picture at its pixel size (at least twice the fit) around
//            that point; drag or scroll to move. Before Python: the plate's 1100 px static
//            picture (WebP, made from the build's native PNG of the plate).
//   drawing  a draw with draw_ms >= 1.5 s fills a lamp line along the panel's foot
//            (#out.drawing, --p): 80 % at the expected time, then on toward the end
//            without ever stopping (a busy machine is slower; the bar says so by moving
//            on, not by parking). A loud draw of a "run" plate turns Run into Stop: its
//            label counts seconds ("■ 12 s", named "Stop, ■ 12 s"), a press stops the draw
//            (app.js stopDraw). A "run" plate shows its expected time beside Run (.run-est).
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
  // A chart's shelf; before the manifest loads, the strip knows it (plates are their own group).
  const shelfOf = (rec) => {
    if (rec && rec.kind) return rec.kind === "plate" ? "atlas" : "everyday";
    const t = rec && thumbOf(rec.id);
    return t ? t.dataset.shelf : "everyday";
  };
  const shown = (t) => t.dataset.shelf === section.dataset.shelf;

  // ---------------------------------------------------------------- strip ends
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
  // The open thumbnail in view, at once (a shelf change), clear of the fades.
  function revealOpen() {
    const on = [...strip.querySelectorAll('.thumb[aria-pressed="true"]')].find(shown);
    if (!on) { strip.scrollLeft = 0; ends(); return; }
    const s = strip.getBoundingClientRect(), r = on.getBoundingClientRect();
    if (r.left < s.left + 48 || r.right > s.right - 48) strip.scrollLeft += r.left - s.left - 48;
    ends();
  }

  // ---------------------------------------------------------------- shelves
  const lastOpen = { atlas: null, everyday: null };
  lastOpen[section.dataset.shelf] = config.hero;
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
      setShelf(r.value, "user");
      const id = lastOpen[r.value];
      if (id) P.selectEntry(id);
      else {
        const first = [...strip.querySelectorAll(".thumb")].find(shown);
        if (first) first.click(); // app.js opens the group's first chart
      }
    });
  }

  // ---------------------------------------------------------------- ground
  const fullDlg = section.querySelector(".pg-full");
  function setGround(g1, g2) {
    for (const el of [matte, fullDlg]) {
      el.style.setProperty("--g1", g1);
      el.style.setProperty("--g2", g2 || g1);
    }
  }
  // The picture's own ground: the mean of its top and of its bottom rows of pixels.
  const canvas = document.createElement("canvas");
  canvas.width = 8; canvas.height = 2;
  const ctx2d = canvas.getContext("2d", { willReadFrequently: true });
  // An edge's ground: the row's mean colour when the row is one colour (as the build's
  // plates.ground_of: no channel's spread over 12), else null.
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
  // A picture that cannot load (offline, a plate never opened online: its picture is cached
  // only once shown) is hidden rather than shown broken, and the run line says why.
  outImg.addEventListener("error", () => {
    out.classList.add("missing");
    if (!navigator.onLine) $("run-state").textContent = "Offline: this chart's picture is not on this device yet.";
  });
  outImg.addEventListener("load", () => out.classList.remove("missing"));
  new MutationObserver(() => {
    const src = outImg.getAttribute("src");
    if (src) sample(src);
    if (fullDlg.open) showFull();
  }).observe(outImg, { attributes: true, attributeFilter: ["src"] });

  // ---------------------------------------------------------------- the open chart
  const fullName = section.querySelector(".full-name");
  const fullUse = section.querySelector(".full-use");
  let runBtn = null, estEl = null;
  function applyEntry(rec) {
    const plate = isPlate(rec);
    out.dataset.kind = plate ? "plate" : "pattern";
    const g = rec.ground || ["#ffffff"]; // a plate's, from the build; the patterns draw on white
    setGround(g[0], g[1]);
    if (outImg.getAttribute("src")) sample(outImg.getAttribute("src")); // a kept live draw's own
    form.textContent = plate ? rec.form || rec.label || "" : "";
    form.hidden = !plate;
    fullName.textContent = plate ? rec.form || rec.label || "" : rec.label || "";
    fullUse.textContent = plate && rec.use_when ? `Use when ${rec.use_when}` : "";
    // A "run" plate says beside Run about how long a draw takes.
    runBtn = runBtn || $("run");
    if (plate && rec.live === "run" && rec.draw_ms) {
      if (!estEl) { estEl = document.createElement("span"); estEl.className = "run-est"; }
      estEl.textContent = `${Math.ceil(rec.draw_ms / 5000) * 5} s`;
      if (!estEl.isConnected) runBtn.append(estEl);
      runBtn.dataset.est = estEl.textContent;
    } else if (estEl) { estEl.remove(); delete runBtn.dataset.est; }
  }
  P.on("entry", ({ id, rec }) => {
    const shelf = shelfOf(rec);
    lastOpen[shelf] = id;
    if (section.dataset.shelf !== shelf) setShelf(shelf, "moved");
    applyEntry(rec);
  });
  // The first chart, before the manifest: the markup's.
  out.dataset.kind = section.dataset.shelf === "atlas" ? "plate" : "pattern";
  {
    const g = (out.dataset.ground || "").split(" ").filter(Boolean);
    if (g.length) setGround(g[0], g[1]);
  }

  // ---------------------------------------------------------------- full-size view
  const fimg = fullDlg.querySelector(".full-img");
  const scroller = fullDlg.querySelector(".full-scroll");
  const zoomBtn = fullDlg.querySelector(".full-zoom");
  const closeBtn = fullDlg.querySelector(".full-close");
  const openBtn = section.querySelector(".full-open");
  let returnTo = null;
  let zoomed = false;
  function showFull() {
    fimg.src = outImg.currentSrc || outImg.src;
    fimg.alt = outImg.alt;
    if (zoomed) fimg.decode().then(() => { if (zoomed) sizeZoom(); }).catch(() => {});
  }
  function sizeZoom() {
    // Fit width of the picture in the view; zoomed: its own pixel size, or twice the fit
    // when that is bigger (a small picture on a large screen still comes closer).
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
    zoomBtn.setAttribute("aria-pressed", String(on));
    zoomBtn.setAttribute("aria-label", on ? "Fit to screen" : "Zoom in");
    zoomBtn.title = on ? "Fit to screen" : "Zoom in";
    if (!on) return;
    // Keep the point that was clicked (or the middle) where it was.
    const s = scroller.getBoundingClientRect();
    const r = fimg.getBoundingClientRect();
    const ax = at ? at.x : s.left + s.width / 2, ay = at ? at.y : s.top + s.height / 2;
    scroller.scrollLeft += r.left + fx * r.width - ax;
    scroller.scrollTop += r.top + fy * r.height - ay;
  }
  function openFull() {
    // One modal at a time: never over the proof sheet.
    if (fullDlg.open || document.querySelector(".proof-dlg[open]")) return;
    returnTo = document.activeElement && document.activeElement !== document.body ? document.activeElement : openBtn;
    showFull();
    setZoom(false);
    fullDlg.showModal();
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
  // Click or tap: zoom in at that point, or back to fit. A mouse drag pans instead.
  let drag = null;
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
  window.addEventListener("resize", () => { if (fullDlg.open && zoomed) sizeZoom(); }, { passive: true });

  // ---------------------------------------------------------------- drawing
  const bar = matte.querySelector(".draw-bar");
  const runState = $("run-state");
  const loadedNeeds = new Set();
  const SCIPY_MS = 8000; // the first draw of a plate that needs scipy loads it first
  const draw = { on: false, t0: 0, est: 0, ticker: null, label: null, labelText: "", counts: false };
  const paint = (p) => bar.style.setProperty("--p", p.toFixed(4));
  // 1 - e^(-1.6 t/est) up to the expected time (0.8 there), then 1 - 0.2 est/t: the
  // two meet at t = est, and the bar keeps moving, ever slower, for as long as it runs.
  const share = (t, est) => (t <= est ? 1 - Math.exp(-1.6 * t / est) : 1 - (1 - Math.exp(-1.6)) * est / t);
  function tick() {
    const t = performance.now() - draw.t0;
    paint(share(t, draw.est));
    if (draw.counts && draw.label && !runBtn.classList.contains("loading")) {
      draw.label.textContent = `■ ${Math.floor(t / 1000)} s`;
      const sr = runBtn.querySelector(".run-sr");
      if (sr && sr.textContent !== "Stop, ") sr.textContent = "Stop, ";
    }
  }
  function startDraw() {
    const rec = P.entry();
    if (!rec || !rec.draw_ms || rec.draw_ms < 1500) return;
    runBtn = runBtn || $("run");
    const needs = (rec.needs || []).filter((n) => !loadedNeeds.has(n));
    Object.assign(draw, { on: true, t0: performance.now(), est: rec.draw_ms + (needs.length ? SCIPY_MS : 0), entry: rec.id });
    // Seconds in Run's label for a loud draw of a "run" plate (its draws take 7 to 35 s).
    draw.counts = rec.live === "run" && out.classList.contains("running");
    draw.label = runBtn.querySelector(".run-label");
    if (draw.counts && draw.label) { draw.labelText = draw.label.textContent; runBtn.classList.add("drawing"); }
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
    runBtn.classList.remove("drawing");
    if (draw.counts && draw.label && /^■ \d+ s$/.test(draw.label.textContent)) {
      draw.label.textContent = draw.labelText;
      const sr = runBtn.querySelector(".run-sr");
      if (sr && !runBtn.classList.contains("loading")) sr.textContent = "";
    }
    setTimeout(() => { if (!draw.on) paint(0); }, 400);
  }
  new MutationObserver(() => {
    const running = runState.dataset.state === "running";
    if (running && !draw.on) startDraw();
    else if (!running && draw.on) endDraw();
  }).observe(runState, { attributes: true, attributeFilter: ["data-state"] });
  // A loud run marks #out.running after #run-state turns "running": look again then.
  new MutationObserver(() => {
    if (draw.on && !draw.counts && out.classList.contains("running")) {
      const rec = P.entry();
      if (rec && rec.live === "run" && draw.label) { draw.counts = true; draw.labelText = draw.label.textContent; runBtn.classList.add("drawing"); }
    }
  }).observe(out, { attributes: true, attributeFilter: ["class"] });
  P.on("result", ({ entry }) => {
    const m = P.manifest();
    const rec = m && m.entries.find((e) => e.id === entry);
    for (const n of (rec && rec.needs) || []) loadedNeeds.add(n);
  });

  // One column (the chart above the code): a press of Run, once Python is live, brings
  // the chart back into view when it has scrolled away above.
  const oneColumn = window.matchMedia("(max-width: 899px)");
  $("run").addEventListener("click", () => {
    if (!oneColumn.matches || !P.isLive()) return;
    if (matte.getBoundingClientRect().bottom < 80) matte.scrollIntoView({ block: "start", behavior: smooth() });
  });

  ends();
  // The strip's widths settle once the web font and the eager thumbnails are in.
  window.addEventListener("load", () => { revealOpen(); }, { once: true });
})();
