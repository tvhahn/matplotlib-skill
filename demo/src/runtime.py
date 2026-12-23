"""Render one chart script and lint it with the skill's own checker.

The same file runs in two places:
  * natively, imported by build.py for the pre-renders and by the parity tests;
  * in the browser, inside the Pyodide web worker (fetched as py/runtime.py).

Two kinds of script:
  * patterns (render): mirrors tests/test_patterns.py. The script is exec'd with the
    namespace the pattern templates assume (plt, sns, np, pd, Path), with its data
    staged under a generic name in the working directory, and the resulting figure
    is passed to check_figure.inspect(). Held to the classic look (all findings).
  * atlas plates (render_plate): the plate file runs as written, as __main__, with
    __file__ at its place in a mirror of the repo (root/skills/matplotlib/atlas/
    <slug>.py; the plate finds fonts and data from there). The figure it saves first
    as PNG is checked the way check_figure.py does (inspected just before that first
    save) and held to the free look, as proof.py does by default: STYLE findings and
    the classic "dimgrey" rule are dropped. The PNG shown is the one the script itself
    saved (its own size, dpi and ground). PDF saves are skipped (not drawn at all).

Proof sheets (proof_sheet): render and render_plate called with keep="<entry>/<variant>"
hold on to the figure they drew (and the rcParams it was drawn under), the last one per
variant of one entry, so the page can ask for the proof sheet of the chart it shows
without drawing it again. The sheet and the list of printed numbers come from the
skill's own scripts/proof.py (shipped byte for byte beside check_figure.py, imported
only when a sheet is first asked for; it needs Pillow, which Pyodide loads with
matplotlib).
"""

import ast
import io
import os
import sys
import time
import traceback
import warnings
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import seaborn as sns  # noqa: E402

import check_figure  # noqa: E402

DPI = 150
# Fixed salt so SVG element ids are identical across rebuilds (determinism gate).
SVG_SALT = "matplotlib-skill-demo"


def reset_style():
    """Undo everything a previous script did to global matplotlib state.

    sns.set_theme() rewrites rcParams; without this a "before" render made after
    a "skill" render would silently inherit the skill's theme.
    """
    plt.close("all")
    matplotlib.rcdefaults()
    matplotlib.use("Agg")
    plt.rcParams["svg.hashsalt"] = SVG_SALT
    np.random.seed(0)  # seeded jitter (P4 strip plots), so live renders match the build


def _figure_text(fig):
    """Title and subtitle as the figure shows them, for alt text."""
    parts = []
    for ax in fig.axes:
        for t in (ax.title, ax._left_title, ax._right_title):
            if t.get_text().strip():
                parts.append(t.get_text().strip())
        for child in ax.texts:
            # The skill's subtitle is an annotation in axes-fraction coordinates above the plot.
            if getattr(child, "xycoords", None) == "axes fraction" and child.get_text().strip():
                parts.append(child.get_text().strip())
    if fig._suptitle is not None and fig._suptitle.get_text().strip():
        parts.insert(0, fig._suptitle.get_text().strip())
    seen = []
    for p in parts:
        p = " ".join(p.split())
        if p not in seen:
            seen.append(p)
    return ". ".join(seen)


def describe_error(exc, name):
    """The exception as the editor shows it: type, message, and the line in the user's script."""
    kind = type(exc).__name__
    if isinstance(exc, SyntaxError) and exc.filename == name:
        return {"type": kind, "message": f"{kind}: {exc.msg}", "line": exc.lineno,
                "traceback": f"  line {exc.lineno}\n    {(exc.text or '').rstrip()}"}
    frames = traceback.extract_tb(exc.__traceback__)
    mine = [f for f in frames if f.filename == name]
    line = mine[-1].lineno if mine else None
    # Show the user's frames and the innermost library frame, not runtime.py's.
    shown = mine[-3:] + ([frames[-1]] if frames and frames[-1].filename != name else [])
    tb = "".join(traceback.format_list(shown))
    return {"type": kind, "message": f"{kind}: {exc}", "line": line, "traceback": tb}


class ScriptError(Exception):
    """The user's script raised; carries the editor-facing description and its output."""

    def __init__(self, info, stdout):
        super().__init__(info["message"])
        self.info = info
        self.stdout = stdout


def run_script(code, workdir, name="chart.py"):
    """Exec a chart script in workdir and return (fig, stdout, ms).

    Raises ScriptError when the script fails or makes no figure; stdout and
    warnings printed before the failure travel with it.
    """
    reset_style()
    old_cwd = os.getcwd()
    old_out, old_err = sys.stdout, sys.stderr
    buf = io.StringIO()
    os.chdir(workdir)
    sys.stdout = sys.stderr = buf
    t0 = time.perf_counter()
    error = None
    try:
        ns = {"plt": plt, "sns": sns, "np": np, "pd": pd, "Path": Path, "__name__": "__main__"}
        exec(compile(code, name, "exec"), ns)
        if not plt.get_fignums():
            error = {"type": "NoFigure", "line": None, "traceback": "",
                     "message": "The script ran, but made no figure to show."}
        else:
            fig = plt.gcf()
            fig.canvas.draw()  # layout is part of the render time
    except (Exception, SystemExit) as exc:  # the user's code: report it, don't crash the worker
        error = describe_error(exc, name)
    finally:
        ms = (time.perf_counter() - t0) * 1000
        sys.stdout, sys.stderr = old_out, old_err
        os.chdir(old_cwd)
    if error:
        plt.close("all")
        raise ScriptError(error, buf.getvalue())
    return fig, buf.getvalue(), ms


def figure_bytes(fig, fmt):
    """Save the figure the way the skill does (tight bbox, 150 DPI), deterministically."""
    meta = {
        "png": {"Software": None},
        "svg": {"Date": None, "Creator": None},
        "pdf": {"CreationDate": None, "Creator": None, "Producer": None},
    }[fmt]
    out = io.BytesIO()
    fig.savefig(out, format=fmt, dpi=DPI, bbox_inches="tight", metadata=meta)
    return out.getvalue()


def png_size(png):
    """(width, height) in pixels from a PNG's IHDR chunk."""
    return int.from_bytes(png[16:20], "big"), int.from_bytes(png[20:24], "big")


def render(code, workdir, name="chart.py", formats=("png",), check=True, keep=None):
    """Run a script, inspect its figure, and return everything the page shows.

    A failing script returns {"ok": False, "error": {...}, "stdout": ...} instead
    of raising, so the page can show the error next to the code. check=False skips
    the checker (issues and counts are None): the page's frames while a value is
    being scrubbed, where the checker can cost more than the render. keep: hold the
    figure for proof_sheet under this key.
    """
    try:
        fig, stdout, ms = run_script(code, workdir, name)
    except ScriptError as err:
        return {"ok": False, "error": err.info, "stdout": err.stdout}
    t0 = time.perf_counter()
    report = check_figure.inspect(fig) if check else None
    inspect_ms = (time.perf_counter() - t0) * 1000
    files = {fmt: figure_bytes(fig, fmt) for fmt in formats}
    result = {
        "ok": True,
        "issues": report["issues"] if report else None,
        "counts": counts(report["issues"]) if report else None,
        "alt": _figure_text(fig),
        "ms": round(ms),
        "inspect_ms": round(inspect_ms),
        "stdout": stdout,
        "files": files,
        "nfigs": len(plt.get_fignums()),
    }
    if "png" in files:
        result["size_px"] = list(png_size(files["png"]))
    if keep:
        keep_figure(keep, fig, "tight")  # the page saves a pattern as the skill does
    plt.close("all")
    return result


def counts(issues):
    c = {"ERROR": 0, "WARN": 0, "STYLE": 0}
    for i in issues:
        c[i["severity"]] = c.get(i["severity"], 0) + 1
    return c


# --------------------------------------------------------------------------- atlas plates

def free_look(issues):
    """proof.py's default look: no STYLE findings and no classic "dimgrey" rule (C1)."""
    return [i for i in issues
            if i["severity"] != "STYLE" and "color='dimgrey'" not in i["message"]]


def plate_alt(code, fig):
    """The plate's docstring head ("Form: claim."), else the figure's titles."""
    try:
        doc = ast.get_docstring(ast.parse(code)) or ""
    except SyntaxError:
        doc = ""
    head = " ".join(doc.partition("\n\n")[0].split())
    return head or _figure_text(fig)


def figure_fonts(fig):
    """Basenames of the font files matplotlib really draws this figure's text with."""
    from matplotlib import font_manager
    from matplotlib.text import Text

    names = set()
    for t in fig.findobj(Text):
        if t.get_visible() and t.get_text().strip():
            names.add(Path(font_manager.findfont(t.get_fontproperties())).name)
    return sorted(names)


def _save_format(fname, kwargs):
    fmt = kwargs.get("format")
    if not fmt and isinstance(fname, (str, os.PathLike)):
        fmt = Path(os.fspath(fname)).suffix.lstrip(".")
    return (fmt or matplotlib.rcParams["savefig.format"]).lower()


def dedupe_fonts():
    """Drop repeats from matplotlib's font list: the plates add the skill's fonts on
    every run (font_manager.addfont appends without checking), so without this the
    list would grow by eleven entries a draw for as long as the page is open."""
    from matplotlib import font_manager as fm

    seen, keep = set(), []
    for f in fm.fontManager.ttflist:
        key = (f.fname, f.name, f.style, f.variant, f.weight, f.stretch)
        if key not in seen:
            seen.add(key)
            keep.append(f)
    if len(keep) != len(fm.fontManager.ttflist):
        fm.fontManager.ttflist = keep
        fm.fontManager._findfont_cached.cache_clear()


def run_plate(code, root, rel_path, formats=("png",), check=True):
    """Run a plate as written; return (saved, stdout, ms, inspect_ms).

    root is the mirror of the repo; rel_path the plate's place in it. The code is
    written there first (so __file__ is a real file, as when run from the repo). saved
    describes the first figure saved as PNG: {"fig", "png" (the file's bytes), "issues"
    (free look, or None when check is False), "svg" (bytes, when asked)}. A script that
    saves no PNG but leaves a figure open gets that figure, saved at 150 dpi.
    Raises ScriptError as run_script does.
    """
    from matplotlib.figure import Figure

    path = Path(root) / rel_path
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(code)
    name = str(path)
    reset_style()
    saved = {}
    timing = {"inspect": 0.0}
    original = Figure.savefig

    def savefig(fig, fname, *args, **kwargs):
        fmt = _save_format(fname, kwargs)
        if fmt == "pdf":
            return None  # the page draws no PDF; this saves the time it takes
        first_png = fmt == "png" and "fig" not in saved
        if first_png and check:
            t0 = time.perf_counter()
            saved["issues"] = free_look(check_figure.inspect(fig)["issues"])
            timing["inspect"] += time.perf_counter() - t0
        out = original(fig, fname, *args, **kwargs)
        if first_png:
            saved["fig"] = fig
            saved["bbox"] = kwargs.get("bbox_inches")
            if hasattr(fname, "getvalue"):
                saved["png"] = fname.getvalue()
            elif isinstance(fname, (str, os.PathLike)):
                saved["png"] = Path(os.fspath(fname)).read_bytes()
            if "svg" in formats:
                buf = io.BytesIO()
                kw = {k: v for k, v in kwargs.items() if k not in ("format", "metadata")}
                original(fig, buf, *args, format="svg", metadata={"Date": None, "Creator": None}, **kw)
                saved["svg"] = buf.getvalue()
        return out

    old_cwd = os.getcwd()
    old_out, old_err = sys.stdout, sys.stderr
    buf = io.StringIO()
    os.chdir(root)
    sys.stdout = sys.stderr = buf
    Figure.savefig = savefig
    t0 = time.perf_counter()
    error = None
    try:
        ns = {"__name__": "__main__", "__file__": name, "__builtins__": __builtins__}
        exec(compile(code, name, "exec"), ns)
        if "fig" not in saved or "png" not in saved:
            if not plt.get_fignums():
                error = {"type": "NoFigure", "line": None, "traceback": "",
                         "message": "The script ran, but saved no PNG and left no figure to show."}
            else:  # edited code that no longer saves: show the figure it left open
                fig = plt.gcf()
                if check:
                    t1 = time.perf_counter()
                    saved["issues"] = free_look(check_figure.inspect(fig)["issues"])
                    timing["inspect"] += time.perf_counter() - t1
                png = io.BytesIO()
                fig.savefig(png, format="png", dpi=DPI)
                saved["fig"], saved["png"] = fig, png.getvalue()
    except (Exception, SystemExit) as exc:  # the user's code: report it, don't crash the worker
        error = describe_error(exc, name)
    finally:
        Figure.savefig = original
        dedupe_fonts()
        ms = (time.perf_counter() - t0 - timing["inspect"]) * 1000
        sys.stdout, sys.stderr = old_out, old_err
        os.chdir(old_cwd)
    if error:
        plt.close("all")
        raise ScriptError(error, buf.getvalue())
    return saved, buf.getvalue(), ms, timing["inspect"] * 1000


def render_plate(code, root, rel_path, formats=("png",), check=True, keep=None):
    """render() for an atlas plate: the same result keys, plus "fonts" (the font files
    the figure's text is drawn with). files["png"] is the script's own PNG; "svg" is
    the same figure saved as SVG with the same savefig arguments, when asked. keep:
    hold the figure for proof_sheet under this key."""
    try:
        saved, stdout, ms, inspect_ms = run_plate(code, root, rel_path, formats, check)
    except ScriptError as err:
        return {"ok": False, "error": err.info, "stdout": err.stdout}
    fig = saved["fig"]
    files = {"png": saved["png"]}
    if "svg" in formats and "svg" in saved:
        files["svg"] = saved["svg"]
    issues = saved.get("issues") if check else None
    result = {
        "ok": True,
        "issues": issues,
        "counts": counts(issues) if issues is not None else None,
        "alt": plate_alt(code, fig),
        "ms": round(ms),
        "inspect_ms": round(inspect_ms),
        "stdout": stdout,
        "files": files,
        "nfigs": len(plt.get_fignums()),
        "size_px": list(png_size(files["png"])),
        "fonts": figure_fonts(fig),
    }
    if keep:
        keep_figure(keep, fig, saved.get("bbox"))
    plt.close("all")
    return result


# --------------------------------------------------------------------------- proof sheet

_kept = {}  # "<entry>/<variant>" -> (fig, rcParams, bbox_inches of the script's save)


def keep_figure(key, fig, bbox):
    """Hold the figure just drawn for proof_sheet: the last one per variant of one
    entry (opening another entry lets the old figures go)."""
    entry = key.rpartition("/")[0]
    for k in [k for k in _kept if k.rpartition("/")[0] != entry]:
        del _kept[k]
    _kept[key] = (fig, dict(matplotlib.rcParams), bbox)


def proof_sheet(key, path="/tmp/proof-sheet.png"):
    """The skill's proof sheet for a kept figure, built by scripts/proof.py itself.

    Returns {"ok", "png" (bytes of the sheet), "size_px", "numbers" (proof.printed_numbers),
    "saved_mm" (proof.saved_size), "smallest_pt", "ms"}, as `proof.py chart.py` prints
    them; {"ok": False, "error"} when no figure is kept under key. The figure is drawn
    under the rcParams it was made with (a later script resets them).
    """
    import proof  # the skill's scripts/proof.py; imports Pillow

    kept = _kept.get(key)
    if kept is None:
        return {"ok": False, "error": {"type": "NoFigure", "line": None, "traceback": "",
                                       "message": "No figure drawn here yet to proof."}}
    fig, rc, bbox = kept
    t0 = time.perf_counter()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # restoring every rcParam may name deprecated ones
        ctx = matplotlib.rc_context(rc)
    with ctx:
        proof.sheet(fig, path)
        numbers = proof.printed_numbers(fig)
        saved_mm = proof.saved_size(fig, bbox)
        sizes = [t.get_fontsize() for _, t, _ in check_figure._collect_texts(fig, cells=True)]
    png = Path(path).read_bytes()
    return {"ok": True, "png": png, "size_px": list(png_size(png)), "numbers": numbers,
            "saved_mm": list(saved_mm), "smallest_pt": round(min(sizes, default=0), 1),
            "ms": round((time.perf_counter() - t0) * 1000)}


def versions():
    import pandas
    import seaborn

    return {
        "python": sys.version.split()[0],
        "matplotlib": matplotlib.__version__,
        "seaborn": seaborn.__version__,
        "pandas": pandas.__version__,
        "numpy": np.__version__,
    }


def warmup():
    """Build matplotlib's font cache and import seaborn's plotting stack once."""
    reset_style()
    sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")
    fig, ax = plt.subplots(figsize=(2, 1))
    ax.set_title("warm-up")
    fig.canvas.draw()
    reset_style()
