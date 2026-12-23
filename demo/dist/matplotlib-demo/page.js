// Commented source: demo/src/js/page.js in the matplotlib-skill repository.
(function () {
  "use strict";
  document.documentElement.classList.remove("no-js");

  var RESET_MS = 2000;

  function labelOf(btn) {
    return btn.querySelector(".copy-label") || btn;
  }

  function show(btn, text) {
    var label = labelOf(btn);
    if (!btn.dataset.copyIdle) btn.dataset.copyIdle = label.textContent;
    label.textContent = text;
    btn.classList.add("copied");
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(function () {
      label.textContent = btn.dataset.copyIdle;
      btn.classList.remove("copied");
    }, RESET_MS);
  }

  function selectText(el) {
    var range = document.createRange();
    range.selectNodeContents(el);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function fallback(btn, el) {
    selectText(el);
    show(btn, "Selected");
  }

  document.addEventListener("click", function (ev) {
    var btn = ev.target.closest && ev.target.closest("button.copy[data-copy-target]");
    if (!btn) return;
    var el = document.getElementById(btn.dataset.copyTarget);
    if (!el) return;
    var text = el.textContent;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(
        function () { show(btn, "Copied"); },
        function () { fallback(btn, el); }
      );
    } else {
      fallback(btn, el);
    }
  });

  window.addEventListener("pageswap", function (e) {
    var vt = e.viewTransition;
    if (!vt || !e.activation) return;
    if (new URL(e.activation.entry.url).pathname !== "/") return;
    vt.skipTransition();
    vt.ready.catch(function () {});
    vt.finished.catch(function () {});
  });
})();
