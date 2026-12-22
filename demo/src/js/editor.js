// A small code editor: a plain <textarea> over a syntax-highlighted <pre>.
// No library and no injected styles, so it works under the page's CSP
// (style-src 'self'); every colour lives in playground.css as a .tok-* class.
// Languages: "python", "csv", and "text" (no highlighting; used for the read-only
// listing of an .npz file).
"use strict";

window.DemoEditor = (() => {
  const KEYWORDS = new Set(("False None True and as assert async await break class continue def del elif else " +
    "except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield").split(" "));
  const BUILTINS = new Set(("abs all any dict enumerate float int len list max min print range round set sorted " +
    "str sum tuple zip isinstance").split(" "));
  const MODULES = new Set(["plt", "sns", "np", "pd", "Path"]);

  // One regex, tried at each position; the first group that matches names the token.
  const PY = new RegExp([
    "(#[^\\n]*)",                                                       // 1 comment
    "((?:[rRbBuUfF]{1,2})?(?:\"\"\"[\\s\\S]*?(?:\"\"\"|$)|'''[\\s\\S]*?(?:'''|$)|\"(?:\\\\.|[^\"\\\\\\n])*\"?|'(?:\\\\.|[^'\\\\\\n])*'?))", // 2 string
    "(\\b\\d[\\d_]*(?:\\.\\d*)?(?:[eE][+-]?\\d+)?\\b|\\.\\d+\\b)",      // 3 number
    "([A-Za-z_][A-Za-z0-9_]*)",                                         // 4 name
    "(@[A-Za-z_][\\w.]*)",                                              // 5 decorator
  ].join("|"), "y");

  function pyTokens(src) {
    const out = [];
    let i = 0;
    let plain = "";
    const flush = () => { if (plain) { out.push([null, plain]); plain = ""; } };
    while (i < src.length) {
      PY.lastIndex = i;
      const m = PY.exec(src);
      if (!m) { plain += src[i]; i += 1; continue; }
      const text = m[0];
      let cls = null;
      if (m[1]) cls = "comment";
      else if (m[2]) cls = "string";
      else if (m[3]) cls = "number";
      else if (m[5]) cls = "deco";
      else if (m[4]) {
        if (KEYWORDS.has(text)) cls = "kw";
        else if (MODULES.has(text)) cls = "mod";
        else if (BUILTINS.has(text)) cls = "builtin";
        else if (src[i + text.length] === "(") cls = "call";
        else if (src[i + text.length] === "=" && src[i + text.length + 1] !== "=" && /[(,\s]$/.test(src.slice(Math.max(0, i - 2), i))) cls = "kwarg";
      }
      if (cls) { flush(); out.push([cls, text]); } else plain += text;
      i += text.length;
    }
    flush();
    return out;
  }

  function csvTokens(src) {
    const out = [];
    const lines = src.split("\n");
    lines.forEach((line, li) => {
      if (li === 0) out.push(["head", line]);
      else {
        for (const part of line.split(/(,)/)) {
          if (part === ",") out.push(["punct", part]);
          else if (/^\s*-?\d[\d.eE+-]*\s*$/.test(part)) out.push(["number", part]);
          else out.push([null, part]);
        }
      }
      if (li < lines.length - 1) out.push([null, "\n"]);
    });
    return out;
  }

  // Split a token stream into one <span class="ln"> per source line, so a line can be marked.
  function paint(pre, tokens, marks) {
    const frag = document.createDocumentFragment();
    let line = document.createElement("span");
    line.className = "ln";
    let n = 1;
    const close = () => {
      if (marks[n]) line.classList.add(marks[n]);
      line.append("\n");
      frag.append(line);
      line = document.createElement("span");
      line.className = "ln";
      n += 1;
    };
    for (const [cls, text] of tokens) {
      const parts = text.split("\n");
      parts.forEach((p, k) => {
        if (p) {
          if (cls) { const s = document.createElement("span"); s.className = `tok-${cls}`; s.textContent = p; line.append(s); }
          else line.append(p);
        }
        if (k < parts.length - 1) close();
      });
    }
    close();
    pre.replaceChildren(frag);
    return n - 1;
  }

  function create({ textarea, hl, gutter, onRun, onChange, onLines }) {
    let lang = "python";
    let marks = {};
    let tabReleased = false;
    let previewText = null; // painted instead of the textarea's text while previewing

    function render() {
      const src = previewText ?? textarea.value;
      const tokens = lang === "python" ? pyTokens(src) : lang === "csv" ? csvTokens(src) : [[null, src]];
      const count = paint(hl, tokens, marks);
      if (onLines) onLines(src.replace(/\n+$/, "").split("\n").length);
      const nums = [];
      for (let k = 1; k <= count; k++) nums.push(String(k));
      gutter.textContent = nums.join("\n") + "\n";
      sync();
    }
    function sync() {
      hl.scrollTop = textarea.scrollTop;
      hl.scrollLeft = textarea.scrollLeft;
      gutter.scrollTop = textarea.scrollTop;
    }

    textarea.addEventListener("input", () => { marks = {}; previewText = null; render(); if (onChange) onChange(); });
    textarea.addEventListener("scroll", sync);
    textarea.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); onRun(); return; }
      if (e.key === "Escape") { tabReleased = true; return; }
      if (e.key === "Tab" && !tabReleased && !e.shiftKey && !textarea.readOnly) {
        e.preventDefault();
        // execCommand keeps the browser's undo history; fall back to a direct edit.
        if (!document.execCommand || !document.execCommand("insertText", false, "    ")) {
          const { selectionStart: a, selectionEnd: b, value } = textarea;
          textarea.value = value.slice(0, a) + "    " + value.slice(b);
          textarea.selectionStart = textarea.selectionEnd = a + 4;
          textarea.dispatchEvent(new Event("input"));
        }
        return;
      }
      tabReleased = false;
    });
    textarea.addEventListener("blur", () => { tabReleased = false; });

    return {
      get value() { return textarea.value; },
      set(value, language, opts = {}) {
        lang = language || "python";
        marks = {};
        previewText = null;
        textarea.readOnly = !!opts.readOnly;
        textarea.value = value;
        textarea.scrollTop = 0;
        textarea.scrollLeft = 0;
        render();
      },
      // Mark lines (1-based) with a class: "err" for the failing line, "changed" for a preset edit.
      mark(lines, cls) {
        marks = {};
        for (const n of lines) marks[n] = cls;
        render();
      },
      // Replace the whole text in place: scroll and selection stay (no undo entry).
      replace(value) {
        const { scrollTop, scrollLeft, selectionStart: a, selectionEnd: b } = textarea;
        previewText = null;
        marks = {};
        textarea.value = value;
        textarea.setSelectionRange(Math.min(a, value.length), Math.min(b, value.length));
        textarea.scrollTop = scrollTop;
        textarea.scrollLeft = scrollLeft;
        render();
      },
      // Paint `value` (and line marks) without touching the textarea; null ends the preview.
      preview(value, lines = [], cls = "changed") {
        previewText = value;
        marks = {};
        for (const n of lines) marks[n] = cls;
        render();
      },
      get previewing() { return previewText !== null; },
      // Replace textarea[start, end) with text as an edit the browser can undo (Ctrl+Z).
      // Ends any preview and fires "input" (so onChange runs).
      commit(start, end, text) {
        previewText = null;
        const { scrollTop, scrollLeft } = textarea;
        if (document.activeElement !== textarea) textarea.focus({ preventScroll: true });
        textarea.setSelectionRange(start, end);
        if (!document.execCommand || !document.execCommand("insertText", false, text)) {
          textarea.setRangeText(text, start, end, "end");
          textarea.dispatchEvent(new Event("input"));
        }
        textarea.scrollTop = scrollTop;
        textarea.scrollLeft = scrollLeft;
        sync();
      },
      reveal(line) {
        const lh = parseFloat(getComputedStyle(textarea).lineHeight) || 20;
        const top = (line - 1) * lh;
        if (top < textarea.scrollTop || top > textarea.scrollTop + textarea.clientHeight - 2 * lh) {
          textarea.scrollTop = Math.max(0, top - textarea.clientHeight / 3);
        }
        sync();
      },
      render,
    };
  }

  return { create, pyTokens };
})();
