// The proof sheet dialog, loaded by proof.js on the first press of "proof" (so it is not
// part of the first view; build.py ships it untagged). window.ProofSheet.open(button)
// shows the skill's proof sheet of the chart on view (Playground.proof(): the worker hands
// the figure it drew last to the skill's own scripts/proof.py): the whole figure, phone
// width, greyscale, deuteranopia and the busiest regions at full size, with every number
// printed on the figure, its saved size and smallest text, as `proof.py chart.py` prints
// them, and the bench's checker lines (the classic look for patterns). Escape or × closes
// it and focus returns to the button; the sheet fits the width, a click (or Enter) shows
// it at full size, where a mouse drag pans; "png" downloads it. Its styles, each scoped
// to the dialog (.proof-dlg: the row's own proof button shares the class proof-btn),
// are added through the CSSOM (the CSP allows no injected <style>) into site.css.
"use strict";

window.ProofSheet = (() => {
  const P = window.Playground;
  const CSS = [
    "#playground .proof-dlg { position: fixed; inset: 0; width: 100vw; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: var(--pg-inlet); color: var(--pg-ink); }",
    "#playground .proof-dlg[open] { display: flex; flex-direction: column; }",
    "#playground .proof-dlg::backdrop { background: rgb(14 21 29 / 0.9); }",
    "#playground .proof-dlg .proof-bar { display: flex; align-items: center; gap: 0.75rem; padding: 0.5rem 0.5rem 0.5rem 1rem; border-bottom: 1px solid var(--pg-hair); font: 0.75rem var(--pg-mono); }",
    "#playground .proof-dlg .proof-title { margin: 0; font: inherit; color: var(--pg-strong); }",
    "#playground .proof-dlg .proof-state { flex: 1; margin: 0; color: var(--pg-dim); }",
    "#playground .proof-dlg .proof-btn { min-width: 2.25rem; height: 2.25rem; padding: 0 0.5rem; border: 1px solid var(--pg-hair); background: none; color: var(--pg-ink); font: inherit; }",
    "#playground .proof-dlg .proof-btn:hover:not(:disabled) { color: var(--pg-strong); }",
    "#playground .proof-dlg .proof-btn:disabled { color: var(--pg-faint); }",
    "#playground .proof-dlg .proof-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 20rem; }",
    "#playground .proof-dlg .proof-scroll { overflow: auto; overscroll-behavior: contain; cursor: zoom-in; background: #fff; }",
    "#playground .proof-dlg .proof-scroll.actual { cursor: grab; }",
    "#playground .proof-dlg .proof-scroll.panning { cursor: grabbing; user-select: none; }",
    "#playground .proof-dlg .proof-img { display: block; width: 100%; height: auto; }",
    "#playground .proof-dlg .actual .proof-img { width: auto; max-width: none; }",
    "#playground .proof-dlg .proof-img[hidden] { display: none; }",
    "#playground .proof-dlg .proof-report { overflow: auto; padding: 1rem; border-left: 1px solid var(--pg-hair); font-size: 0.8125rem; line-height: 1.45; }",
    "#playground .proof-dlg .proof-report p { margin: 0 0 0.75rem; }",
    "#playground .proof-dlg .proof-h { margin: 1rem 0 0.375rem; font-size: 0.75rem; font-weight: 500; color: var(--pg-dim); }",
    "#playground .proof-dlg .proof-report ul { margin: 0; padding-left: 1rem; }",
    "#playground .proof-dlg .proof-report li + li { margin-top: 0.25rem; }",
    "#playground .proof-dlg :focus-visible { outline: 2px solid var(--pg-lamp); outline-offset: -2px; }",
    "@media (max-width: 767px) { #playground .proof-dlg .proof-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: 3fr 2fr; } #playground .proof-dlg .proof-report { border-left: 0; border-top: 1px solid var(--pg-hair); } }",
  ];
  const el = (tag, cls, text, attrs) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    return e;
  };
  const FIT = "Proof sheet, fitted";
  let btn, dlg, img, scroll, report, status, save, url, name, busy = null;

  function styles() {
    const sheet = [...document.styleSheets].find((s) => /site\.css(\?|$)/.test(s.href || ""));
    if (!sheet) return;
    for (const rule of CSS) sheet.insertRule(rule, sheet.cssRules.length);
  }

  function make() {
    styles();
    dlg = el("dialog", "proof-dlg", null, { "aria-labelledby": "proof-title" });
    status = el("p", "proof-state", null, { role: "status" });
    save = el("button", "proof-btn", "png", { type: "button", title: "Download the proof sheet as PNG" });
    const close = el("button", "proof-btn", "×", { type: "button", "aria-label": "Close", title: "Close (Esc)" });
    const bar = el("div", "proof-bar");
    bar.append(el("h2", "proof-title", "Proof sheet", { id: "proof-title" }), status, save, close);
    scroll = el("div", "proof-scroll", null, { tabindex: "0", role: "region", "aria-label": FIT });
    img = el("img", "proof-img", null, { alt: "Proof sheet: the whole figure, at phone width, in greyscale, as seen with deuteranopia, and its busiest regions at full size" });
    scroll.append(img);
    report = el("div", "proof-report", null, { tabindex: "0", role: "region", "aria-label": "Numbers printed on the figure" });
    const body = el("div", "proof-body");
    body.append(scroll, report);
    dlg.append(bar, body);
    (document.getElementById("playground") || document.body).append(dlg);
    close.addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => btn.focus({ preventScroll: true }));
    save.addEventListener("click", () => {
      const a = el("a", null, null, { href: url, download: `${name}-proof.png` });
      document.body.append(a);
      a.click();
      a.remove();
    });
    // A click that did not pan toggles fit and full size, keeping the clicked point under
    // the pointer. A mouse drag pans; touch scrolls natively.
    const zoom = (e) => {
      if (img.hidden) return;
      const r = img.getBoundingClientRect();
      const fx = e ? (e.clientX - r.left) / r.width : 0, fy = e ? (e.clientY - r.top) / r.height : 0;
      const actual = scroll.classList.toggle("actual");
      scroll.setAttribute("aria-label", actual ? "Proof sheet at full size" : FIT);
      if (!e) return;
      const s = scroll.getBoundingClientRect();
      scroll.scrollLeft = fx * img.offsetWidth - (e.clientX - s.left);
      scroll.scrollTop = fy * img.offsetHeight - (e.clientY - s.top);
    };
    let pan = null;
    const stop = () => { pan = null; scroll.classList.remove("panning"); };
    scroll.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      pan = { x: e.clientX, y: e.clientY, l: scroll.scrollLeft, t: scroll.scrollTop, moved: false };
      scroll.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    scroll.addEventListener("pointermove", (e) => {
      if (!pan) return;
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (!pan.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      pan.moved = true;
      scroll.classList.add("panning");
      scroll.scrollLeft = pan.l - dx;
      scroll.scrollTop = pan.t - dy;
    });
    scroll.addEventListener("pointerup", (e) => { if (pan && !pan.moved) zoom(e); stop(); });
    scroll.addEventListener("pointercancel", stop);
    scroll.addEventListener("click", (e) => { if (e.pointerType && e.pointerType !== "mouse") zoom(e); });
    scroll.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); zoom(); } });
  }

  function fill(r) {
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([r.png], { type: "image/png" }));
    name = r.name;
    Object.assign(img, { src: url, width: r.size_px[0], height: r.size_px[1], hidden: false });
    save.disabled = false;
    status.textContent = `${(r.ms / 1000).toFixed(1)} s`;
    status.title = `Built in your browser by the skill's proof.py in ${r.ms} ms`;
    const list = (items, cls, none) => {
      if (!items.length) return el("p", null, none);
      const ul = el("ul", cls);
      for (const t of items) ul.append(el("li", null, t));
      return ul;
    };
    report.replaceChildren(
      el("p", null, `Saved size: ${r.saved_mm[0]} x ${r.saved_mm[1]} mm; smallest text ${r.smallest_pt.toFixed(1)} pt`),
      el("h3", "proof-h", "Numbers a reader will take as fact (recompute each a second way)"),
      list(r.numbers, "proof-nums", "None printed."),
      el("h3", "proof-h", "Checker"),
      list((r.issues || []).map((i) => `${i.severity} ${i.message}`), "proof-issues", "No faults found."),
    );
    scroll.classList.remove("actual");
    scroll.setAttribute("aria-label", FIT);
    scroll.scrollTo(0, 0);
    report.scrollTo(0, 0);
  }

  async function open(button) {
    btn = button;
    if (!dlg) make();
    if (!dlg.open) dlg.showModal();
    if (busy) return;
    img.hidden = true;
    save.disabled = true;
    report.replaceChildren();
    status.textContent = "Building…";
    status.title = "";
    busy = P.proof().catch((err) => ({ ok: false, error: { message: err && err.timeout ? "The proof sheet took too long." : String((err && err.message) || err) } }));
    const r = await busy;
    busy = null;
    if (r.ok) fill(r);
    else status.textContent = r.error.message;
  }

  return { open };
})();
