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

  var menu = document.querySelector(".nav-menu");
  if (menu) {
    var toggle = menu.querySelector("summary");
    var closer = menu.querySelector(".nav-close");
    var shut = function () {
      menu.open = false;
      toggle.focus({ preventScroll: true });
    };
    menu.addEventListener("toggle", function () {
      if (menu.open && closer) closer.focus({ preventScroll: true });
    });
    if (closer) closer.addEventListener("click", shut);
    document.addEventListener("keydown", function (e) {
      if (!menu.open) return;
      if (e.key === "Escape") { e.preventDefault(); shut(); return; }
      if (e.key !== "Tab") return;
      var stops = Array.prototype.slice.call(menu.querySelectorAll(".nav-close, .nav-panel a[href]"));
      if (!stops.length) return;
      var first = stops[0], last = stops[stops.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || stops.indexOf(at) < 0)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || stops.indexOf(at) < 0)) { e.preventDefault(); first.focus(); }
    });
  }

  window.addEventListener("pageswap", function (e) {
    var vt = e.viewTransition;
    if (!vt || !e.activation) return;
    if (new URL(e.activation.entry.url).pathname !== "/") return;
    vt.skipTransition();
    vt.ready.catch(function () {});
    vt.finished.catch(function () {});
  });
})();
