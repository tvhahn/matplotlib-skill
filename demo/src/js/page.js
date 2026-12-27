// Page-wide behaviour that needs no Python: the no-js switch, the Copy buttons, the
// phone menu's keys and the blog's pageswap guard.
//
// Copy buttons (plan 6.6): <button class="copy" data-copy-target="<id>"> anywhere on the
// page, including ones added later (the gallery dialog), via one delegated listener.
// The label lives in a .copy-label child when there is one, else the button itself.
// Clipboard API first; when it is missing (plain http) or rejects, the block's text is
// selected so Ctrl+C / Cmd+C copies it.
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

  // The phone menu (header.html, a <details> that opens without JavaScript), as the blog's
  // MobileMenu.tsx behaves: opening it moves focus to "Close menu"; Escape and "Close
  // menu" close it and give focus back to "Toggle menu"; Tab and Shift+Tab stay inside
  // the panel. (A click outside the panel lands on the open summary, which closes it.)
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

  // The blog's pageswap guard, copied from the site: a navigation to the home page
  // skips the cross-document view transition, as it does on the blog.
  window.addEventListener("pageswap", function (e) {
    var vt = e.viewTransition;
    if (!vt || !e.activation) return;
    if (new URL(e.activation.entry.url).pathname !== "/") return;
    vt.skipTransition();
    vt.ready.catch(function () {});
    vt.finished.catch(function () {});
  });
})();
