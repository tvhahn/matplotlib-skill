// Commented source: demo/src/js/proof.js in the matplotlib-skill repository.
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
