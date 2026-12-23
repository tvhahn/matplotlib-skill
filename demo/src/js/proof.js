// The proof control: the word "proof", a small button beside the checker's badge. It is
// always on: when the picture on view is not a live draw of the code on view (before
// Python, after an edit, a Stop or a link), a press first does what Run would
// (Playground.prepareProof: start Python, draw the code; a link's code still waits for
// Run, and the run line says so), the button counting the seconds meanwhile ("proof 7 s",
// aria-busy), then opens the sheet. Its first opening loads proof-sheet.js (the dialog and
// its styles, kept out of the first view): the skill's proof sheet of the chart on view,
// built by the skill's own proof.py.
"use strict";

(() => {
  const P = window.Playground;
  const png = document.getElementById("dl-png");
  if (!P || !P.proof || !png) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "dl-proof";
  btn.className = "proof-btn";
  btn.textContent = "proof";
  btn.title = "Proof sheet: phone width, greyscale, colour-blind, the busiest regions at full size, and every number printed";
  btn.setAttribute("aria-haspopup", "dialog");
  // Beside the checker's badge: the proof is the rest of the check.
  const badge = document.getElementById("check-count");
  (badge || png.closest(".downloads") || png).after(btn);

  let loading = null;
  let busy = false;
  function counting(on) {
    busy = on;
    clearInterval(counting.timer);
    if (!on) { btn.textContent = "proof"; btn.removeAttribute("aria-busy"); btn.classList.remove("busy"); return; }
    const t0 = performance.now();
    btn.setAttribute("aria-busy", "true");
    btn.classList.add("busy");
    const tick = () => { btn.textContent = `proof ${Math.floor((performance.now() - t0) / 1000)} s`; };
    tick();
    counting.timer = setInterval(tick, 250);
  }
  btn.addEventListener("click", async () => {
    if (busy || document.querySelector("#playground .pg-full[open]")) return; // one modal at a time
    if (!P.drawn()) {
      counting(true);
      let r;
      try { r = await P.prepareProof(); } catch (err) { r = { ok: false, error: { message: String(err && err.message || err) } }; }
      counting(false);
      if (!r.ok) return; // the run line says why (held, a failed draw or start)
    }
    loading = loading || new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "proof-sheet.js";
      s.onload = resolve;
      s.onerror = () => { loading = null; reject(new Error("proof-sheet.js did not load")); };
      document.head.append(s);
    });
    try {
      await loading;
      window.ProofSheet.open(btn);
    } catch (err) { console.warn(err.message); }
  });
})();
