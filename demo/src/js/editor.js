// A small code editor: a plain <textarea> over a syntax-highlighted <pre>.
// No library and no injected styles, so it works under the page's CSP
// (style-src 'self'); every colour lives in playground.css as a .tok-* class.
// Languages: "python", "csv", and "text" (no highlighting; used for the read-only
// listing of an .npz file). A data text over PLAIN_OVER characters (your own CSV can be
// 2 MB) is not highlighted: the layer under it is emptied and the textarea shows its own
// text (class "raw"), so a keystroke lays out one copy of the text, not two.
"use strict";

window.DemoEditor = (() => {
  const KEYWORDS = new Set(("False None True and as assert async await break class continue def del elif else " +
    "except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield").split(" "));
  const BUILTINS = new Set(("abs all any dict enumerate float int len list max min print range round set sorted " +
    "str sum tuple zip isinstance").split(" "));
  const MODULES = new Set(["plt", "sns", "np", "pd", "Path"]);
  const PLAIN_OVER = 200000;

  // One regex, tried at each position; the first group that matches names the token.
  const PY = new RegExp([
    "(#[^\\n]*)",                                                       // 1 comment
    "((?:[rRbBuUfF]{1,2})?(?:\"\"\"[\\s\\S]*?(?:\"\"\"|$)|'''[\\s\\S]*?(?:'''|$)|\"(?:\\\\.|[^\"\\\\\\n])*\"?|'(?:\\\\.|[^'\\\\\\n])*'?))", // 2 string
    "(\\b\\d[\\d_]*(?:\\.\\d*)?(?:[eE][+-]?\\d+)?\\b|\\.\\d+\\b)",      // 3 number
    "([A-Za-z_][A-Za-z0-9_]*)",                                         // 4 name
    "(@[A-Za-z_][\\w.]*)",                                              // 5 decorator
  ].join("|"), "y");

  // Scrub handles (scrub.js): number literals ("num"), True/False ("bool"), and strings
  // that name a colour ("color") or one of the skill's palettes ("pal"). Each handle is
  // { kind, start, end, text, line } over the source; for a string, start..end is the
  // text between the quotes. Numbers inside strings, f-strings and comments are never
  // handles, since those are tokenized whole. A minus sign is part of a number when it is
  // unary (after an operator, a bracket, a comma, "=" or the start of the line).
  const SIMPLE_NUM = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
  const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
  let palettes = new Map(); // name -> { colors, cmap }
  let probe = null;
  const named = new Map();
  // A CSS colour for a matplotlib colour string, or null. Named colours are the CSS4
  // names (matplotlib's list is the same); the canvas normalises them to hex.
  function cssColor(name) {
    if (HEX.test(name)) return name;
    if (!/^[a-z]{3,20}$/i.test(name) || /^(transparent|currentcolor|inherit|initial|none)$/i.test(name)) return null;
    if (named.has(name)) return named.get(name);
    if (!probe) probe = document.createElement("canvas").getContext("2d");
    let v = null;
    if (probe) {
      probe.fillStyle = "#010203";
      probe.fillStyle = name;
      v = probe.fillStyle === "#010203" ? null : probe.fillStyle;
    }
    named.set(name, v);
    return v;
  }
  function unaryMinusAt(src, i) {
    if (src[i - 1] !== "-") return false;
    let k = i - 2;
    while (k >= 0 && (src[k] === " " || src[k] === "\t")) k--;
    return k < 0 || /[(\[{,=:+\-*/%<>!&|^~\n]/.test(src[k]);
  }
  function stringHandle(text, at) {
    const m = /^([rRuU]?)(["'])([^"'\\\n]*)\2$/.exec(text);
    if (!m) return null;
    const content = m[3];
    const start = at + m[1].length + 1;
    const css = cssColor(content);
    if (css) return { kind: "color", start, end: start + content.length, text: content, css };
    const pal = palettes.get(content);
    if (pal) return { kind: "pal", start, end: start + content.length, text: content, colors: pal.colors };
    return null;
  }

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
      let h = null;
      if (cls === "number" && SIMPLE_NUM.test(text)) {
        const neg = unaryMinusAt(src, i);
        h = { kind: "num", start: neg ? i - 1 : i, end: i + text.length, text: (neg ? "-" : "") + text };
      } else if (cls === "kw" && (text === "True" || text === "False")) {
        h = { kind: "bool", start: i, end: i + text.length, text };
      } else if (cls === "string") {
        h = stringHandle(text, i);
      }
      if (cls) { flush(); out.push([cls, text, h]); } else plain += text;
      i += text.length;
    }
    flush();
    return out;
  }

  function csvTokens(src) {
    const out = [];
    const lines = src.split("\n");
    let at = 0;
    lines.forEach((line, li) => {
      if (li === 0) out.push(["head", line]);
      else {
        let pos = at;
        for (const part of line.split(/(,)/)) {
          if (part === ",") out.push(["punct", part]);
          else if (/^\s*-?\d[\d.eE+-]*\s*$/.test(part)) {
            const m = /^(\s*)(-?(?:\d+(?:\.\d*)?|\.\d+))(\s*)$/.exec(part);
            const h = m ? { kind: "num", start: pos + m[1].length, end: pos + m[1].length + m[2].length, text: m[2] } : null;
            if (m && m[1]) out.push([null, m[1]]);
            if (m) out.push(["number", m[2], h]); else out.push(["number", part]);
            if (m && m[3]) out.push([null, m[3]]);
          } else out.push([null, part]);
          pos += part.length;
        }
      }
      at += line.length + 1;
      if (li < lines.length - 1) out.push([null, "\n"]);
    });
    return out;
  }

  // Split a token stream into one <span class="ln"> per source line, so a line can be marked.
  // A handle's span gets "sc sc-<kind>" and data-h (its index in `handles`); a colour or
  // palette span carries its colours as custom properties (CSSOM, allowed by the CSP).
  function paint(pre, tokens, marks, handles, hot) {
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
    for (const [cls, text, h] of tokens) {
      if (h && !text.includes("\n")) {
        h.line = n;
        const s = document.createElement("span");
        s.className = `tok-${cls} sc sc-${h.kind}${hot && hot.start === h.start ? ` ${hot.cls}` : ""}`;
        s.dataset.h = String(handles.length);
        if (h.kind === "color") s.style.setProperty("--sw", h.css);
        if (h.kind === "pal") s.style.setProperty("--pal", `linear-gradient(90deg, ${h.colors.join(", ")})`);
        s.textContent = text;
        line.append(s);
        handles.push(h);
        continue;
      }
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
    let handles = [];       // scrub handles of the painted text, in source order
    let hot = null;         // { start, cls }: the handle under the pointer or being scrubbed
    let gutterCount = -1;   // lines the gutter numbers

    function render() {
      const src = previewText ?? textarea.value;
      handles = [];
      let count;
      const raw = lang !== "python" && src.length > PLAIN_OVER;
      textarea.classList.toggle("raw", raw);
      if (raw) {
        if (hl.firstChild) hl.replaceChildren();
        count = 1;
        for (let i = src.indexOf("\n"); i >= 0; i = src.indexOf("\n", i + 1)) count++;
      } else {
        const tokens = lang === "python" ? pyTokens(src) : lang === "csv" ? csvTokens(src) : [[null, src]];
        count = paint(hl, tokens, marks, handles, hot);
      }
      if (onLines) onLines(src.replace(/\n+$/, "").split("\n").length);
      if (count !== gutterCount) {
        gutterCount = count;
        const nums = [];
        for (let k = 1; k <= count; k++) nums.push(String(k));
        gutter.textContent = nums.join("\n") + "\n";
      }
      sync();
    }
    function sync() {
      hl.scrollTop = textarea.scrollTop;
      hl.scrollLeft = textarea.scrollLeft;
      gutter.scrollTop = textarea.scrollTop;
    }

    textarea.addEventListener("input", (e) => { marks = {}; previewText = null; render(); if (onChange) onChange(e); });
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
        if (textarea.value === value) { render(); return; } // keeps the undo history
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
      // --- scrub handles (scrub.js) ---
      get handles() { return handles; },
      get lang() { return lang; },
      get previewText() { return previewText; },
      // The handle under a viewport point, or null. Line from y (one row per line, no
      // wrapping), then the handle spans of that line by their boxes.
      handleAt(x, y) {
        const r = hl.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
        const cs = getComputedStyle(hl);
        const lh = parseFloat(cs.lineHeight) || 20;
        const row = Math.floor((y - r.top - parseFloat(cs.paddingTop) + hl.scrollTop) / lh);
        const ln = hl.children[row];
        if (!ln) return null;
        for (const sp of ln.querySelectorAll(".sc")) {
          const b = sp.getBoundingClientRect();
          if (x >= b.left - 1 && x <= b.right + 1 && b.right > r.left && b.left < r.right) return handles[Number(sp.dataset.h)] || null;
        }
        return null;
      },
      // The handle that contains (or ends at) a source offset, or null.
      handleAtOffset(pos) {
        return handles.find((h) => h.start <= pos && pos <= h.end) || null;
      },
      spanOf(h) {
        const k = handles.indexOf(h);
        return k < 0 ? null : hl.querySelector(`[data-h="${k}"]`);
      },
      // Highlight one handle (by start offset) with a class; null clears it.
      setHot(start, cls = "hot") {
        const next = start == null ? null : { start, cls };
        if ((hot && hot.start) === (next && next.start) && (hot && hot.cls) === (next && next.cls)) return;
        hot = next;
        for (const sp of hl.querySelectorAll(".sc.hot, .sc.live")) sp.classList.remove("hot", "live");
        if (hot) {
          const h = handles.find((x) => x.start === hot.start);
          const sp = h && this.spanOf(h);
          if (sp) sp.classList.add(hot.cls);
        }
      },
      setPalettes(map) {
        palettes = new Map(Object.entries(map || {}));
        render();
      },
      get palettes() { return palettes; },
      // Scroll so that a line (1-based) is the first one in view (no focus, no selection).
      top(line) {
        const cs = getComputedStyle(textarea);
        const lh = parseFloat(cs.lineHeight) || 20;
        // The line's top edge at the top of the box: no half line above it.
        textarea.scrollTop = Math.max(0, (line - 1) * lh + (parseFloat(cs.paddingTop) || 0));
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

  return { create, pyTokens, cssColor };
})();
