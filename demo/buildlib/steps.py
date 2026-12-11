"""The step ladder (#steps): one chart, from matplotlib's defaults to the P1 template.

Reads demo/steps.yaml and the scripts demo/src/steps/<pattern>/N.py, renders each step
natively and ships, per step N (0-based, the file index):

    py/steps/<pattern>/N.py      the script (Packet 5: data-step="N" loads this file)
    img/steps/<pattern>-N.svg    the pre-render

Build rules (each a BuildError):
  - one script per steps.yaml entry, numbered 0..n-1, and no others;
  - the last script equals the entry's shipped skill script byte for byte;
  - every step runs;
  - each step's picture differs from the previous one by more than min_pixel_change
    (share of changed pixels after padding both PNGs to a common white canvas);
  - steps.yaml copy holds no em-dash.

The lines a step added are computed (difflib against the previous script, file header
excluded), and checker counts and messages are recorded from the render.

Also exports the small helpers buildlib/critic.py shares: py_html (night-code token
spans), issues_list_html, checker_line.
"""

import difflib
import html
import io
import re

import yaml

from buildlib import BuildError, atomic_write, render_native

SOURCE_LABEL = "TEMPLATE, RENDERED BY THIS BUILD"
ADAPTER_MARK = "# --- demo: data adapter"
PRINCIPLE_RE = re.compile(r"^\s*(\d+)\.\s+(.*?)\s+\(", re.MULTILINE)


# --------------------------------------------------------------------------- shared html

_KEYWORDS = set(("False None True and as assert async await break class continue def del elif else "
                 "except finally for from global if import in is lambda nonlocal not or pass raise "
                 "return try while with yield").split())
_BUILTINS = set(("abs all any dict enumerate float int len list max min print range round set sorted "
                 "str sum tuple zip isinstance").split())
_MODULES = {"plt", "sns", "np", "pd", "Path"}
# Same token classes, in the same order, as the editor's tokenizer (src/js/editor.js).
_PY = re.compile(
    r"(#[^\n]*)"
    r"|((?:[rRbBuUfF]{1,2})?(?:\"(?:\\.|[^\"\\\n])*\"?|'(?:\\.|[^'\\\n])*'?))"
    r"|(\b\d[\d_]*(?:\.\d*)?(?:[eE][+-]?\d+)?\b|\.\d+\b)"
    r"|([A-Za-z_][A-Za-z0-9_]*)")


def py_html(src):
    """Python source as escaped HTML with tok-* spans (colours live in theme.css)."""
    out, i = [], 0
    while i < len(src):
        m = _PY.match(src, i)
        if not m:
            out.append(html.escape(src[i]))
            i += 1
            continue
        text, cls = m.group(0), None
        if m.group(1):
            cls = "comment"
        elif m.group(2):
            cls = "string"
        elif m.group(3):
            cls = "number"
        elif m.group(4):
            nxt = src[m.end():m.end() + 2]
            if text in _KEYWORDS:
                cls = "kw"
            elif text in _MODULES:
                cls = "mod"
            elif text in _BUILTINS:
                cls = "builtin"
            elif nxt[:1] == "(":
                cls = "call"
            elif nxt[:1] == "=" and nxt[1:2] != "=" and re.search(r"[(,\s]$", src[max(0, i - 2):i]):
                cls = "kwarg"
        esc = html.escape(text)
        out.append(f'<span class="tok-{cls}">{esc}</span>' if cls else esc)
        i = m.end()
    return "".join(out)


def checker_line(counts):
    """'Checker: clean' or 'Checker: 1 error, 2 style issues' from recorded counts."""
    names = (("ERROR", "error"), ("WARN", "warning"), ("STYLE", "style issue"))
    parts = [f"{counts[k]} {w}{'s' * (counts[k] != 1)}" for k, w in names if counts.get(k)]
    return "Checker: " + (", ".join(parts) if parts else "clean")


def issues_list_html(issues, cls="chk-issues"):
    """The checker's messages, verbatim, each with a severity chip."""
    if not issues:
        return f'<ul class="{cls}"><li class="chk-none">No issues.</li></ul>'
    items = "\n".join(
        f'<li><span class="chk-sev chk-sev-{i["severity"].lower()}">{i["severity"]}</span> '
        f'<span class="chk-msg">{html.escape(i["message"])}</span></li>' for i in issues)
    return f'<ul class="{cls}">\n{items}\n</ul>'


def no_em_dash(text, where):
    if "\u2014" in text:
        raise BuildError(f"{where}: authored copy contains an em-dash")
    return text


# --------------------------------------------------------------------------- diff, pixels

def body(code):
    """The script without its file header (the comment lines before the data adapter)."""
    k = code.find(ADAPTER_MARK)
    if k < 0:
        raise BuildError(f"step script has no {ADAPTER_MARK!r} line")
    return code[k:]


def added_hunks(prev, cur):
    """Groups of lines `cur` adds or changes relative to `prev`, blank edge lines trimmed."""
    a, b = body(prev).splitlines(), body(cur).splitlines()
    hunks = []
    for tag, _i1, _i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag in ("replace", "insert"):
            lines = b[j1:j2]
            while lines and not lines[0].strip():
                lines.pop(0)
            while lines and not lines[-1].strip():
                lines.pop()
            if lines:
                hunks.append(lines)
    return hunks


def _rgb(png):
    import matplotlib.image as mpimg

    a = mpimg.imread(io.BytesIO(png), format="png")
    return a[..., :3] if a.ndim == 3 else a[..., None].repeat(3, axis=2)


def pixel_change(png_a, png_b):
    """Share of pixels that differ (any channel by more than 4%), on a common white canvas."""
    import numpy as np

    if png_a == png_b:
        return 0.0
    a, b = _rgb(png_a), _rgb(png_b)
    h, w = max(a.shape[0], b.shape[0]), max(a.shape[1], b.shape[1])

    def pad(x):
        c = np.ones((h, w, 3), dtype=np.float32)
        c[: x.shape[0], : x.shape[1]] = x
        return c

    return float((np.abs(pad(a) - pad(b)).max(axis=2) > 0.04).mean())


# --------------------------------------------------------------------------- build

def principles(ctx):
    return {int(n): t for n, t in PRINCIPLE_RE.findall((ctx.skill / "SKILL.md").read_text())}


def step_item_html(s, entry_id, total):
    n = s["n"]
    code = "\n".join("\n".join(h) for h in s["added"]) if n else s["body"].rstrip("\n")
    hunks_html = ('<span class="step-gap" aria-hidden="true">⋮</span>\n').join(
        py_html("\n".join(h)) + "\n" for h in s["added"]) if n else py_html(code) + "\n"
    nlines = sum(len(h) for h in s["added"]) if n else len(code.splitlines())
    strip = ("The script, matplotlib's defaults" if n == 0
             else f"Added in this step · {nlines} line{'s' * (nlines != 1)}")
    principle = (f'\n    <p class="step-principle">Principle {s["principle"]}: '
                 f'{html.escape(s["principle_text"])}</p>' if s.get("principle") else "")
    w, h = s["size_px"]
    return f"""<li class="step" id="step-{n}" data-step="{n}">
  <figure class="fig step-fig">
    <div class="fig-matte"><img src="{s['img']}" alt="{html.escape(s['alt'])}" width="{w}" height="{h}" loading="lazy" decoding="async"></div>
    <figcaption><span class="fig-label">{s['label']}</span> {html.escape(s['caption'])}</figcaption>
  </figure>
  <div class="step-text">
    <p class="step-n ps-meta">Step {n + 1} of {total}</p>
    <h3 class="step-title">{html.escape(s['title'])}</h3>
    <p class="step-why">{html.escape(s['why'])}</p>{principle}
    <div class="step-check">
      <p class="chk-line">{html.escape(checker_line(s['counts']))}</p>
      {issues_list_html(s['issues'])}
    </div>
    <div class="code-block step-code">
      <div class="code-strip"><span class="code-strip-label">{strip}</span></div>
      <pre tabindex="0" aria-label="Lines step {n + 1} adds"><code>{hunks_html}</code></pre>
    </div>
    <p class="step-run"><a class="ps-link" href="#playground" data-run="{entry_id}" data-step="{n}">Open this step in the playground</a></p>
  </div>
</li>"""


def build(ctx):
    cfg = yaml.safe_load((ctx.demo / "steps.yaml").read_text())
    entry_id = cfg["entry"]
    rec = next((e for e in ctx.entries if e["id"] == entry_id), None)
    if rec is None:
        raise BuildError(f"steps.yaml: entry {entry_id} is not in the catalog")
    pattern = rec["pattern"]
    script_dir = ctx.src / "steps" / pattern
    steps_cfg = cfg["steps"]
    total = len(steps_cfg)
    if not 2 <= total <= 8:
        raise BuildError(f"steps.yaml: {total} steps; the ladder has 2 to 8")
    found = sorted(p.name for p in script_dir.glob("*.py"))
    want = sorted(f"{n}.py" for n in range(total))
    if found != want:
        raise BuildError(f"src/steps/{pattern}/ holds {found}; steps.yaml needs exactly {want}")

    skill_script = (ctx.ship_dir / rec["variants"]["skill"]["script"]).read_text()
    last = (script_dir / f"{total - 1}.py").read_text()
    if last != skill_script:
        raise BuildError(f"src/steps/{pattern}/{total - 1}.py is not byte-identical to the "
                         f"{entry_id} skill script ({rec['variants']['skill']['script']})")

    data_src = ctx.ship_dir / rec["data"]
    pr = principles(ctx)
    threshold = float(cfg["min_pixel_change"])
    steps, prev_code, prev_png = [], None, None
    for n, sc in enumerate(steps_cfg):
        where = f"steps.yaml step {n}"
        title, why = no_em_dash(sc["title"], where), no_em_dash(sc["why"], where)
        code = (script_dir / f"{n}.py").read_text()
        r = render_native(code, data_src, rec["data_as"], f"{n}.py")
        png = r["files"]["png"]
        change = None
        if prev_png is not None:
            change = pixel_change(prev_png, png)
            if change <= threshold:
                raise BuildError(f"step {n} changes {change:.2%} of the picture from step {n - 1}; "
                                 f"steps.yaml requires more than {threshold:.2%}")
        script_rel = ctx.ship(f"py/steps/{pattern}/{n}.py", code)
        img_rel = ctx.ship(f"img/steps/{pattern}-{n}.svg", r["files"]["svg"])
        atomic_write(ctx.native_dir / f"steps-{pattern}-{n}.png", png)
        s = {"n": n, "title": title, "why": why, "script": script_rel, "img": img_rel,
             "size_px": r["size_px"], "counts": r["counts"], "issues": r["issues"],
             "pixel_change": None if change is None else round(change, 4),
             "body": body(code), "added": added_hunks(prev_code, code) if prev_code else []}
        if n and not s["added"]:
            raise BuildError(f"step {n} adds no lines to step {n - 1}")
        if sc.get("principle"):
            k = int(sc["principle"])
            if k not in pr:
                raise BuildError(f"{where}: principle {k} is not in SKILL.md")
            s["principle"], s["principle_text"] = k, pr[k]
        s["label"] = SOURCE_LABEL if n == total - 1 else ""
        s["caption"] = (f"Step {n + 1} of {total}: {title}."
                        + (" This is the P1 template, unchanged." if n == total - 1 else ""))
        chart = r["alt"] or "the chart"
        s["alt"] = (f"Step {n + 1} of {total}, {title}: horizontal bar chart, {chart}.")
        steps.append(s)
        prev_code, prev_png = code, png

    items = "\n".join(step_item_html(s, entry_id, total) for s in steps)
    max_w = max(s["size_px"][0] for s in steps)
    max_h = max(s["size_px"][1] for s in steps)
    first = steps[0]
    values = {
        "STEPS_ITEMS": items,
        "STEPS_TOTAL": total,
        "STEPS_MAX": total - 1,
        "STEPS_ENTRY": entry_id,
        "STEPS_W": max_w,
        "STEPS_H": max_h,
        "STEPS_FIRST_IMG": first["img"],
        "STEPS_FIRST_ALT": html.escape(first["alt"]),
    }
    manifest = {
        "entry": entry_id,
        "pattern": pattern,
        "min_pixel_change": threshold,
        "steps": [{"n": s["n"], "title": s["title"], "why": s["why"], "script": s["script"],
                   "img": s["img"], "size_px": s["size_px"], "counts": s["counts"],
                   "issues": s["issues"], "pixel_change": s["pixel_change"],
                   "added_lines": sum(len(h) for h in s["added"]),
                   **({"principle": s["principle"]} if s.get("principle") else {})}
                  for s in steps],
    }
    return {"values": values, "manifest": manifest}
