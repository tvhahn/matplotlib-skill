// The proof control: the word "proof", a small button beside the checker's badge. Like png it needs a live
// draw, so it follows #dl-png's disabled state. Its first press loads proof-sheet.js
// (the dialog and its styles, kept out of the first view), then every press opens it:
// the skill's proof sheet of the chart on view, built by the skill's own proof.py.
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
  const follow = () => { btn.disabled = png.disabled; };
  follow();
  // Beside the checker's badge: the proof is the rest of the check.
  const badge = document.getElementById("check-count");
  (badge || png.closest(".downloads") || png).after(btn);
  new MutationObserver(follow).observe(png, { attributes: true, attributeFilter: ["disabled"] });

  let loading = null;
  btn.addEventListener("click", async () => {
    if (document.querySelector("#playground .pg-full[open]")) return; // one modal at a time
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
