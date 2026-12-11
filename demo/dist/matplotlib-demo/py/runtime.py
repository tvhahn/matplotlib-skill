"""Render one chart script and lint it with the skill's own checker.

The same file runs in two places:
  * natively, imported by build.py for the pre-renders and by the parity tests;
  * in the browser, inside the Pyodide web worker (fetched as py/runtime.py).

It mirrors tests/test_patterns.py: the script is exec'd with the namespace the
pattern templates assume (plt, sns, np, pd, Path), with its data staged under a
generic name in the working directory, and the resulting figure is passed to
check_figure.inspect().
"""

import io
import os
import sys
import time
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


def run_script(code, workdir, name="chart.py"):
    """Exec a chart script in workdir and return (fig, stdout, ms)."""
    reset_style()
    old_cwd = os.getcwd()
    old_stdout = sys.stdout
    buf = io.StringIO()
    os.chdir(workdir)
    sys.stdout = buf
    t0 = time.perf_counter()
    try:
        ns = {"plt": plt, "sns": sns, "np": np, "pd": pd, "Path": Path, "__name__": "__demo__"}
        exec(compile(code, name, "exec"), ns)
        fig = plt.gcf()
        fig.canvas.draw()  # layout is part of the render time
    finally:
        ms = (time.perf_counter() - t0) * 1000
        sys.stdout = old_stdout
        os.chdir(old_cwd)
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


def render(code, workdir, name="chart.py", formats=("png",)):
    """Run a script, inspect its figure, and return everything the page shows."""
    fig, stdout, ms = run_script(code, workdir, name)
    t0 = time.perf_counter()
    report = check_figure.inspect(fig)
    inspect_ms = (time.perf_counter() - t0) * 1000
    files = {fmt: figure_bytes(fig, fmt) for fmt in formats}
    result = {
        "issues": report["issues"],
        "counts": counts(report["issues"]),
        "alt": _figure_text(fig),
        "ms": round(ms),
        "inspect_ms": round(inspect_ms),
        "stdout": stdout,
        "files": files,
    }
    if "png" in files:
        result["size_px"] = list(png_size(files["png"]))
    plt.close("all")
    return result


def counts(issues):
    c = {"ERROR": 0, "WARN": 0, "STYLE": 0}
    for i in issues:
        c[i["severity"]] = c.get(i["severity"], 0) + 1
    return c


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
