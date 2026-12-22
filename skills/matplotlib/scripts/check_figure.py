# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "matplotlib",
#     "seaborn",
#     "numpy",
#     "pandas",
# ]
# ///
"""Run a chart script and report layout and style problems in its figures.

Measures what is hard to see in a downsized PNG: text that collides with
other text, legends sitting on data, labels running off into a neighbouring
panel, crowded tick labels, unreadably small fonts, and style-invariant drift.

Colour, axis and text rules (all WARN):
    C1  a title or axis label is not dimgrey (labels in a series colour pass)
    C2  two chromatic line or scatter series in one panel have nearly the same
        colour (CIELAB distance < 15) and the same style; greys and sequential
        ramps (3+ colours of one hue stepping in lightness) are exempt
    C3  a chromatic line or marker, or any text, has contrast under 1.6:1
        against what is really behind it (page, panel, bar, image, halo or box); grey
        lines (reference lines, baselines) are exempt
    C4  bars on a linear value axis whose range leaves out zero
    C5  a string with unescaped '$' pairs that look like currency, which
        mathtext would render in italic with the spaces dropped
    C6  a label inside a bar segment that is wider or taller than the segment
    C7  page text (headline, scope line) that runs over a panel's points or bars

Usage:
    uv run check_figure.py chart.py          # human-readable report
    uv run check_figure.py --json chart.py   # machine-readable

The chart script runs exactly as it would normally (same cwd, same outputs).
Each figure is inspected at the moment it is first saved (or shown).
Exit code is 1 if any ERROR was found, else 0.
"""

import argparse
import json
import logging
import os
import re
import runpy
import shutil
import sys
import tomllib
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.collections import (  # noqa: E402
    LineCollection,
    PathCollection,
    QuadMesh,
)
from matplotlib.colors import to_hex, to_rgb, to_rgba  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402
from matplotlib.patches import Rectangle  # noqa: E402
from matplotlib.text import Text  # noqa: E402

# Overlap smaller than this fraction of the smaller box is treated as touching,
# not colliding (antialiasing and font descenders make 1-2 px contact common).
OVERLAP_FRAC = 0.08
# Below ~6.5 pt text is hard to read in print and on a laptop screen at 100%.
MIN_FONT_PT = 6.5
LIGHTGREY = to_rgb("lightgrey")

_inspected = {}  # id(fig) -> report
_saves = {}  # id(fig) -> list of save kwargs


def _short(s, n=40):
    s = " ".join(str(s).split())
    return s if len(s) <= n else s[: n - 1] + "…"


def _is_colorbar(ax):
    return getattr(ax, "_colorbar", None) is not None or ax.get_label() == "<colorbar>"


def _is_heatmap(ax):
    """A mesh, or an image coarse enough for its pixels to be labelled cells."""
    if any(isinstance(c, QuadMesh) for c in ax.collections):
        return True
    return any(np.prod(np.shape(im.get_array())[:2]) <= 2500 for im in ax.images)


def _visible_ticklabels(axis):
    lo, hi = sorted(axis.get_view_interval())
    span = (hi - lo) or 1.0
    out = []
    for tick in axis.get_major_ticks():
        loc = tick.get_loc()
        if loc is None or not (lo - 1e-9 * span <= loc <= hi + 1e-9 * span):
            continue
        for lab in (tick.label1, tick.label2):
            if lab.get_visible() and lab.get_text().strip():
                out.append(lab)
    return out


def _collect_texts(fig, cells=False):
    """Every visible, non-empty text as (kind, Text, axes index).

    Labels in heatmap cells are left out unless `cells` is true.
    """
    items = []
    axes = fig.get_axes()
    if fig._suptitle is not None:
        items.append(("suptitle", fig._suptitle, None))
    for t in fig.texts:
        items.append(("figure text", t, None))
    for i, ax in enumerate(axes):
        if not ax.get_visible():
            continue
        for t in (ax.title, ax._left_title, ax._right_title):
            items.append(("title", t, i))
        items.append(("x label", ax.xaxis.label, i))
        items.append(("y label", ax.yaxis.label, i))
        for t in _visible_ticklabels(ax.xaxis):
            items.append(("x tick", t, i))
        for t in _visible_ticklabels(ax.yaxis):
            items.append(("y tick", t, i))
        if cells or not _is_heatmap(
            ax
        ):  # heatmap cell labels are meant to sit on cells
            for t in ax.texts:
                items.append(("annotation", t, i))
    seen, out = set(), []
    for k, t, i in items:  # suptitle also lives in fig.texts
        if id(t) not in seen and t.get_visible() and t.get_text().strip():
            seen.add(id(t))
            out.append((k, t, i))
    return out


def _legends(fig):
    out = []
    for i, ax in enumerate(fig.get_axes()):
        leg = ax.get_legend()
        if leg is not None and leg.get_visible():
            out.append((leg, i))
        for art in ax.artists:  # legends re-added with ax.add_artist()
            if art.__class__.__name__ == "Legend" and art.get_visible():
                out.append((art, i))
    for leg in fig.legends:
        if leg.get_visible():
            out.append((leg, None))
    return out


def _overlap_frac(a, b):
    w = min(a.x1, b.x1) - max(a.x0, b.x0)
    h = min(a.y1, b.y1) - max(a.y0, b.y0)
    if w <= 0 or h <= 0:
        return 0.0
    smaller = min(a.width * a.height, b.width * b.height) or 1.0
    return (w * h) / smaller


def _text_poly(t, box, r):
    """Corners of the text's (possibly rotated) rectangle in display space."""
    rot = t.get_rotation()
    if rot % 90 == 0:
        return np.array(
            [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]]
        )
    t.set_rotation(0)
    flat = Text.get_window_extent(t, r)
    t.set_rotation(rot)
    th = np.radians(rot)
    u = np.array([np.cos(th), np.sin(th)]) * flat.width / 2
    n = np.array([-np.sin(th), np.cos(th)]) * flat.height / 2
    c = np.array([(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2])
    return np.array([c - u - n, c + u - n, c + u + n, c - u + n])


def _collide(pa, pb, margin):
    """Separating-axis test on two convex quads, each shrunk by `margin` px."""

    def shrink(p):
        c = p.mean(axis=0)
        span = np.linalg.norm(p - c, axis=1, keepdims=True)
        return c + (p - c) * np.clip(1 - margin / np.maximum(span, 1e-9), 0, 1)

    pa, pb = shrink(pa), shrink(pb)
    for poly in (pa, pb):
        for k in range(4):
            edge = poly[(k + 1) % 4] - poly[k]
            axis = np.array([-edge[1], edge[0]])
            a, b = pa @ axis, pb @ axis
            if a.max() <= b.min() or b.max() <= a.min():
                return False
    return True


def _data_points(ax):
    """Display-space points of the data marks on ax (lines, scatter, segments)."""
    pts = []
    for line in ax.lines:
        if not line.get_visible():
            continue
        xy = np.column_stack(line.get_data(orig=False)).astype(float)
        if len(xy) == 0:
            continue
        d = line.get_transform().transform(xy)
        d = d[np.isfinite(d).all(axis=1)]
        if len(d) > 1:  # densify so a legend over a line segment is caught
            t = np.linspace(0, 1, 12)[:, None, None]
            d = (d[:-1] * (1 - t) + d[1:] * t).reshape(-1, 2)
        pts.append(d)
    for coll in ax.collections:
        if not coll.get_visible():
            continue
        if isinstance(coll, PathCollection):
            offs = coll.get_offsets()
            if len(offs):
                pts.append(
                    coll.get_offset_transform().transform(np.asarray(offs, float))
                )
        elif isinstance(coll, LineCollection):
            for seg in coll.get_segments():
                if len(seg) > 1:
                    d = coll.get_transform().transform(np.asarray(seg, float))
                    t = np.linspace(0, 1, 12)[:, None, None]
                    pts.append((d[:-1] * (1 - t) + d[1:] * t).reshape(-1, 2))
    if not pts:
        return np.empty((0, 2))
    allp = np.vstack(pts)
    return allp[np.isfinite(allp).all(axis=1)]


def _bars(ax):
    return [
        p
        for p in ax.patches
        if isinstance(p, Rectangle)
        and p.get_visible()
        and p is not ax.patch
        and p.get_width() != 0
        and p.get_height() != 0
    ]


def _points_in(bbox, pts, shrink=2.0):
    if len(pts) == 0:
        return 0
    x0, x1 = bbox.x0 + shrink, bbox.x1 - shrink
    y0, y1 = bbox.y0 + shrink, bbox.y1 - shrink
    inside = (pts[:, 0] > x0) & (pts[:, 0] < x1) & (pts[:, 1] > y0) & (pts[:, 1] < y1)
    return int(inside.sum())


# --- colour, axis and mathtext rules (C1-C6) ---------------------------------

DIMGREY = to_rgb("dimgrey")
WHITE = (1.0, 1.0, 1.0)
# C2: CIE76 distance below which two series colours read as the same hue
# (#d73027 vs #bd0c0c is 8.9; #4575b4 vs #91bfdb is 34.9).
MIN_DELTA_E = 15.0
# C2: LAB chroma below which a colour is a grey (context series are exempt).
GREY_CHROMA = 10.0
# C3: WCAG contrast against the background. #fee090 is 1.29, lightgrey 1.50,
# #bdbdbd 1.88, so 1.6 catches the yellow and passes the emphasis grey.
MIN_CONTRAST = 1.6
_DOLLAR = re.compile(r"(?<!\\)\$")
_PLAIN_WORD = re.compile(r"(?<!\\)\s[A-Za-z]{2,}\b")


def _over_white(rgba):
    """RGBA composited over white, as the eye sees it on the page."""
    r, g, b, a = to_rgba(rgba)
    return tuple(a * np.array([r, g, b]) + (1 - a) * np.ones(3))


def _lab(rgb):
    """sRGB (0-1) to CIELAB (D65)."""
    c = np.asarray(rgb, float)[:3]
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m = np.array(
        [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]
    )
    xyz = m @ lin / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.array([116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])])


def _chroma(rgb):
    lab = _lab(rgb)
    return float(np.hypot(lab[1], lab[2]))


def _delta_e(a, b):
    return float(np.linalg.norm(_lab(a) - _lab(b)))


def _contrast(fg, bg=WHITE):
    def lum(c):
        c = np.asarray(c, float)[:3]
        lin = np.where(c <= 0.03928, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
        return float(lin @ [0.2126, 0.7152, 0.0722])

    hi, lo = sorted((lum(fg), lum(bg)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def _hex(rgb):
    return to_hex(rgb[:3])


def _is_data_line(ax, line):
    """A visible Line2D in data coordinates (axhline/axvline are excluded)."""
    if not line.get_visible() or not line.get_transform().contains_branch(ax.transData):
        return False
    drawn = line.get_linestyle() not in ("None", "", " ") or line.get_marker() not in (
        "None",
        "",
        " ",
        None,
    )
    return drawn and len(line.get_xdata(orig=False)) > 0


def _collection_colors(coll):
    """Distinct opaque face colours of a scatter (edge colours when hollow)."""
    fc = np.asarray(coll.get_facecolors())
    if len(fc) == 0 or not fc[:, 3].any():
        fc = np.asarray(coll.get_edgecolors())
    if len(fc) == 0:
        return []
    uniq = np.unique(np.round(fc, 3), axis=0)
    return [tuple(c) for c in uniq if c[3] > 0]


def _marker_key(coll):
    paths = coll.get_paths()
    if not paths:
        return None
    return tuple(np.round(paths[0].vertices, 2).ravel())


def _series(ax):
    """(label, opaque rgb, style key) per line or scatter colour group on ax.

    The style key holds the mark type, line style, marker and whether the mark
    is faint (alpha < 0.6), so a faint copy of a colour counts as a new style.
    """
    out = []
    for line in ax.lines:
        if _is_data_line(ax, line):
            rgba = to_rgba(line.get_color(), line.get_alpha())
            key = (
                "line",
                str(line.get_linestyle()),
                str(line.get_marker()),
                rgba[3] < 0.6,
            )
            out.append((line.get_label(), rgba[:3], key))
    for coll in ax.collections:
        if not isinstance(coll, PathCollection) or not coll.get_visible():
            continue
        if not len(coll.get_offsets()):
            continue
        colors = _collection_colors(coll)
        if len(colors) > 12:  # a colormap, not categorical groups
            continue
        for c in colors:
            alpha = coll.get_alpha()  # None, a scalar, or one value per point
            alpha = c[3] if alpha is None else float(np.min(alpha))
            key = ("scatter", _marker_key(coll), alpha < 0.6)
            out.append((coll.get_label(), tuple(c[:3]), key))
    return out


def _is_ramp(colors):
    """True for 3+ colours of one hue family stepping in lightness: a sequential
    palette (cubehelix, Blues_d) that encodes order, where neighbours are close
    on purpose."""
    labs = sorted({tuple(np.round(_lab(c), 1)) for c in colors})
    if len(labs) < 3:
        return False
    lightness = [lab[0] for lab in labs]
    if min(np.diff(lightness)) < 4:
        return False
    hues = np.sort([np.degrees(np.arctan2(b, a)) % 360 for _, a, b in labs])
    gaps = np.diff(np.append(hues, hues[0] + 360))
    return 360 - gaps.max() <= 90


def _named(label):
    return bool(label) and not str(label).startswith("_")


def _without_texts(fig, texts):
    """The page as pixels with these texts left out, to see what is behind them."""
    for t in texts:
        t.draw = lambda *_, **__: None  # shadows the method on this one object
    try:
        fig.canvas.draw()
        page = np.asarray(fig.canvas.buffer_rgba()).copy()
    finally:
        for t in texts:
            del t.draw
    return page


def _background(page, t, tb):
    """Colour behind a text: its own box, else its halo, else the page's pixels."""
    patch = t.get_bbox_patch()
    if patch is not None and patch.get_visible() and patch.get_facecolor()[3] > 0:
        return _over_white(patch.get_facecolor())
    for effect in t.get_path_effects():
        halo = getattr(effect, "_gc", {}).get("foreground")
        if halo is not None:
            return to_rgb(halo)
    h, w = page.shape[:2]
    x0, x1 = (int(np.clip(v, 0, w)) for v in (tb.x0, tb.x1 + 1))
    y0, y1 = (int(np.clip(h - v, 0, h)) for v in (tb.y1 + 1, tb.y0))
    if x1 <= x0 or y1 <= y0:
        return WHITE
    px = page[y0:y1, x0:x1].reshape(-1, 4) / 255.0
    return _over_white(tuple(np.median(px, axis=0)))


def _ground(ax):
    """Colour of the panel, or of the page where the panel is transparent."""
    for patch in (ax.patch, ax.figure.patch):
        if patch.get_visible() and patch.get_facecolor()[3] > 0.5:
            return _over_white(patch.get_facecolor())
    return WHITE


def _ink(fig, t):
    """Mask of the pixels a text's own letters cover (no halo, box or arrow)."""
    from matplotlib.backends.backend_agg import RendererAgg

    w, h = fig.canvas.get_width_height(physical=True)
    r = RendererAgg(w, h, fig.dpi)
    effects = t.get_path_effects()
    t.set_path_effects([])
    try:
        Text.draw(t, r)
    finally:
        t.set_path_effects(effects)
    return np.asarray(r.buffer_rgba())[..., 3] > 60


def _letters_clear(fig, ta, tb):
    """True for two stacked lines whose boxes meet but whose letters do not.

    A text's box includes room for ascenders and descenders, so the tightly set
    lines of a large headline overlap as boxes. Lines whose letters share more
    than a third of their height are still a collision, touching or not.
    """
    if ta.get_rotation() or tb.get_rotation():
        return False
    a, b = _ink(fig, ta), _ink(fig, tb)
    near = a.copy()
    for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
        near |= np.roll(a, step, axis=axis)
    if (near & b).any():
        return False
    ra, rb = (np.flatnonzero(m.any(axis=1)) for m in (a, b))
    if not len(ra) or not len(rb):
        return False
    shared = min(ra[-1], rb[-1]) - max(ra[0], rb[0])
    return shared < min(np.ptp(ra), np.ptp(rb)) / 3


def _math_trap(s):
    """True when a string's unescaped '$' pairs look like currency, not math.

    Two unescaped '$' switch on mathtext. Real math ("$R^2$", r"$\\bf{(a)}$")
    passes; "$6 to $230" (a plain word inside the pair) and "$50-$100" (a digit
    right after the closing '$') are flagged.
    """
    idx = [m.start() for m in _DOLLAR.finditer(s)]
    if len(idx) < 2:
        return False
    for a, b in zip(idx[0::2], idx[1::2]):
        if _PLAIN_WORD.search(s[a + 1 : b]):
            return True
        if b + 1 < len(s) and s[b + 1].isdigit():
            return True
    return False


def _colour_rules(fig, r, vis, boxes, add, where):
    """C1-C6: colour, contrast, bar baselines, mathtext and in-bar labels."""
    axes = fig.get_axes()

    # C1 titles and axis labels are dimgrey (data-coloured labels are exempt)
    data_cols = []
    for _, ax in vis:
        data_cols += [c for _, c, _ in _series(ax)]
        data_cols += [to_rgb(p.get_facecolor()) for p in _bars(ax)]
    labels = []
    if fig._suptitle is not None:
        labels.append(("suptitle", fig._suptitle, None))
    for name in ("_supxlabel", "_supylabel"):
        if getattr(fig, name, None) is not None:
            labels.append(("figure label", getattr(fig, name), None))
    for i, ax in enumerate(axes):
        if not ax.get_visible():
            continue
        for t in (ax.title, ax._left_title, ax._right_title):
            labels.append(("title", t, i))
        labels.append(("x label", ax.xaxis.label, i))
        labels.append(("y label", ax.yaxis.label, i))
    for kind, t, i in labels:
        if not (t.get_visible() and t.get_text().strip()):
            continue
        col = to_rgb(t.get_color())
        if np.abs(np.array(col) - DIMGREY).max() <= 0.06:
            continue
        if any(_delta_e(col, d) < 3 for d in data_cols):
            continue  # a label in a series colour doubles as its legend
        add(
            "WARN",
            f"{kind} '{_short(t.get_text())}' ({where(i)}) is {_hex(col)} — "
            "titles and axis labels are color='dimgrey'",
        )

    for j, ax in vis:
        # C2 two chromatic series that read as the same colour
        series = [
            (lab, rgba, key)
            for lab, rgba, key in _series(ax)
            if _chroma(rgba) >= GREY_CHROMA
        ]
        if _is_ramp([c for _, c, _ in series]):
            series = []  # ordered magnitude: neighbours are meant to be close
        flagged, near = set(), []
        for a in range(len(series)):
            for b in range(a + 1, len(series)):
                la, ca, ka = series[a]
                lb, cb, kb = series[b]
                if ka != kb:
                    continue
                d = _delta_e(ca, cb)
                # identical colours on unnamed artists are one series in pieces
                if d >= MIN_DELTA_E or (d < 1 and not (_named(la) and _named(lb))):
                    continue
                pair = tuple(sorted((_hex(ca), _hex(cb))))
                if pair in flagged:
                    continue
                flagged.add(pair)
                names = (
                    f"'{_short(la, 20)}' and '{_short(lb, 20)}'"
                    if _named(la) and _named(lb)
                    else f"{pair[0]} and {pair[1]}"
                )
                near.append(f"{names} (ΔE {d:.0f})")
        if near:
            more = f", and {len(near) - 2} more pairs" if len(near) > 2 else ""
            add(
                "WARN",
                f"panel {j}: series {'; '.join(near[:2])}{more} have nearly the same "
                "colour and style — pick more distinct colours or vary "
                "linestyle/marker, unless the colour runs along an order",
            )

        # C3 data marks too pale to read against the panel
        ground = _ground(ax)
        pale = set()
        for line in ax.lines:
            if _is_data_line(ax, line):
                cols = [to_rgb(line.get_color())]
                if line.get_linestyle() in ("None", "", " "):  # markers only
                    cols = [
                        to_rgb(line.get_markerfacecolor()),
                        to_rgb(line.get_markeredgecolor()),
                    ]
                if (
                    all(c != ground for c in cols)
                    and max(map(_chroma, cols)) >= GREY_CHROMA  # grey = reference
                    and max(_contrast(c, ground) for c in cols) < MIN_CONTRAST
                ):
                    pale.add(_hex(cols[0]))
        for coll in ax.collections:
            if (
                isinstance(coll, PathCollection)
                and coll.get_visible()
                and len(coll.get_offsets())
            ):
                for c in _collection_colors(coll)[:12]:
                    if (
                        _chroma(c) >= GREY_CHROMA
                        and _contrast(c, ground) < MIN_CONTRAST
                    ):
                        pale.add(_hex(c))
        if pale:
            add(
                "WARN",
                f"panel {j}: lines or markers in {sorted(pale)} have contrast "
                f"under {MIN_CONTRAST}:1 on their ground — use a stronger colour "
                "(#fee090 is for filled areas only)",
            )

        # C4 bars on a linear value axis that leaves out zero
        for cont in ax.containers:
            if cont.__class__.__name__ != "BarContainer" or not any(
                p.get_visible() for p in cont.patches
            ):
                continue
            vertical = getattr(cont, "orientation", "vertical") == "vertical"
            axis = ax.yaxis if vertical else ax.xaxis
            if axis.get_scale() != "linear":
                continue
            lo, hi = sorted(axis.get_view_interval())
            tol = 1e-9 * ((hi - lo) or 1.0)
            if not (lo - tol <= 0 <= hi + tol):
                name = "y" if vertical else "x"
                add(
                    "WARN",
                    f"panel {j}: bars on a {name} axis from {lo:,.4g} to {hi:,.4g} "
                    "that leaves out zero — bar length must encode the value; "
                    "start the axis at 0 or use dots",
                )
                break

        # C6 a label inside a bar segment that does not fit in it
        if not _is_heatmap(ax):
            bars = [(p, p.get_window_extent(r)) for p in _bars(ax)]
            for t in ax.texts:
                if not (t.get_visible() and t.get_text().strip()):
                    continue
                tb = Text.get_window_extent(t, r)
                cx, cy = (tb.x0 + tb.x1) / 2, (tb.y0 + tb.y1) / 2
                for _, pb in reversed(bars):
                    if not pb.contains(cx, cy):
                        continue
                    if tb.width > pb.width + 1 or tb.height > pb.height + 1:
                        add(
                            "WARN",
                            f"label '{_short(t.get_text())}' ({where(j)}) is "
                            f"{tb.width:.0f}x{tb.height:.0f} px inside a "
                            f"{pb.width:.0f}x{pb.height:.0f} px bar segment — "
                            "drop labels on thin segments or place them outside",
                        )
                    break

    # C3 text too pale against what is behind it
    pale_text = []
    texts = [(t, i, tb) for _, t, i, tb in boxes]
    for leg, i in _legends(fig):
        for t in leg.get_texts():
            if t.get_visible() and t.get_text().strip():
                texts.append((t, None, Text.get_window_extent(t, r)))
    page = _without_texts(fig, [t for t, _, _ in texts])
    for t, i, tb in texts:
        bg = _background(page, t, tb)
        if _contrast(to_rgb(t.get_color()), bg) < MIN_CONTRAST:
            pale_text.append(
                f"'{_short(t.get_text(), 20)}' ({_hex(to_rgb(t.get_color()))})"
            )
    if pale_text:
        add(
            "WARN",
            f"text {', '.join(pale_text[:3])} has contrast under {MIN_CONTRAST}:1 "
            "against its background — use dimgrey, or white only on dark fills",
        )

    # C5 unescaped '$' pairs that switch on mathtext
    seen = set()
    for t in fig.findobj(match=Text):
        s = t.get_text()
        if s in seen or not t.get_visible() or "$" not in s:
            continue
        seen.add(s)
        if _math_trap(s):
            add(
                "WARN",
                f"text '{_short(s)}' has unescaped '$' pairs — matplotlib renders "
                r"the span as math (italic, spaces dropped); write \$ for a "
                "literal dollar sign",
            )


def inspect(fig):
    fig.canvas.draw()
    r = fig.canvas.get_renderer()
    issues = []

    def add(sev, msg):
        issues.append({"severity": sev, "message": msg})

    def where(i):
        return f"panel {i}" if i is not None else "figure"

    # --- text vs text ---
    texts = _collect_texts(fig)
    # Text.get_window_extent on an Annotation measures only the label, not the arrow.
    boxes = [(k, t, i, Text.get_window_extent(t, r)) for k, t, i in texts]
    polys = [_text_poly(t, b, r) for _, t, _, b in boxes]
    margin = 1.5 * fig.dpi / 100  # ignore hairline contact from antialiasing
    tick_pairs = {}
    for a in range(len(boxes)):
        ka, ta, ia, ba = boxes[a]
        for b in range(a + 1, len(boxes)):
            kb, tb, ib, bb = boxes[b]
            if ia == ib and {ka, kb} == {"x tick", "y tick"}:
                continue  # the two "0" labels meeting at the origin corner
            if not _collide(polys[a], polys[b], margin):
                continue
            if ka == kb and ka in ("x tick", "y tick") and ia == ib:
                tick_pairs.setdefault((ka, ia), []).append(
                    (ta.get_text(), tb.get_text())
                )
                continue
            if _letters_clear(fig, ta, tb):
                continue
            add(
                "ERROR",
                f"{ka} '{_short(ta.get_text())}' ({where(ia)}) overlaps "
                f"{kb} '{_short(tb.get_text())}' ({where(ib)})",
            )
    for (kind, i), pairs in tick_pairs.items():
        n_labels = len({x for p in pairs for x in p})
        eg = ", ".join(f"'{_short(x, 15)}'/'{_short(y, 15)}'" for x, y in pairs[:2])
        add(
            "ERROR",
            f"{n_labels} {kind} labels collide in {where(i)} (e.g. {eg}) — "
            "rotate, abbreviate, thin the ticks, or widen the figure",
        )

    # --- legends vs text and data ---
    for leg, i in _legends(fig):
        lb = leg.get_window_extent(r)
        for k, t, ti, tb in boxes:
            if _overlap_frac(lb, tb) > OVERLAP_FRAC:
                add(
                    "ERROR",
                    f"legend ({where(i)}) overlaps {k} '{_short(t.get_text())}'",
                )
        for j, ax in enumerate(fig.get_axes()):
            if not ax.get_visible() or _is_colorbar(ax):
                continue
            n = _points_in(lb, _data_points(ax))
            nbars = sum(
                _overlap_frac(lb, p.get_window_extent(r)) > 0.15 for p in _bars(ax)
            )
            if n or nbars:
                what = f"{n} data points" if n else f"{nbars} bars"
                add(
                    "WARN",
                    f"legend ({where(i)}) covers {what} in {where(j)} — move it "
                    "to an empty region or outside the axes",
                )

    # --- annotations vs data, and annotations spilling into another panel ---
    axes = fig.get_axes()
    for k, t, i, tb in boxes:
        if k != "annotation":
            continue
        ax = axes[i]
        n = _points_in(tb, _data_points(ax))
        if n and not (t.get_bbox_patch() or t.get_path_effects()):  # boxed or haloed
            add(
                "WARN",
                f"annotation '{_short(t.get_text())}' sits on {n} data points "
                f"in {where(i)} — offset it or use ax.annotate() with an arrow",
            )
        for j, other in enumerate(axes):
            if j != i and other.get_visible() and not _is_colorbar(other):
                if _overlap_frac(ax.get_window_extent(r), other.get_window_extent(r)):
                    continue  # an inset, or panels that share the page on purpose
                if _overlap_frac(tb, other.get_window_extent(r)) > 0.3:
                    add(
                        "ERROR",
                        f"annotation '{_short(t.get_text())}' from {where(i)} "
                        f"spills into {where(j)}",
                    )

    # --- page text (title, scope line, source) running into a panel's marks ---
    for k, t, _, tb in boxes:
        if k != "figure text" or t.get_bbox_patch() or t.get_path_effects():
            continue
        for j, ax in enumerate(axes):
            if not ax.get_visible() or _is_colorbar(ax) or not ax.axison:
                continue
            n = _points_in(tb, _data_points(ax))
            nbars = sum(
                _overlap_frac(p.get_window_extent(r), tb) > 0.02 for p in _bars(ax)
            )
            if n or nbars:
                what = f"{n} data points" if n else f"{nbars} bars"
                add(
                    "WARN",
                    f"figure text '{_short(t.get_text())}' runs over {what} in "
                    f"{where(j)} — start the axes lower",
                )

    # --- panels overlapping each other ---
    vis = [
        (j, a) for j, a in enumerate(axes) if a.get_visible() and not _is_colorbar(a)
    ]
    for x in range(len(vis)):
        for y in range(x + 1, len(vis)):
            (ja, a), (jb, b) = vis[x], vis[y]
            if _overlap_frac(a.get_window_extent(r), b.get_window_extent(r)) > 0.05:
                add(
                    "WARN",
                    f"panel {ja} and panel {jb} overlap (inset axes are fine; "
                    "otherwise fix the layout)",
                )

    # --- readability ---
    small = sorted(
        {
            round(t.get_fontsize(), 1)
            for _, t, _, _ in boxes
            if t.get_fontsize() < MIN_FONT_PT
        }
    )
    if small:
        add("WARN", f"text at {small} pt is below {MIN_FONT_PT} pt — hard to read")
    for j, ax in vis:
        has_content = ax.lines or ax.collections or _bars(ax) or ax.images or ax.texts
        if not has_content:
            add(
                "WARN",
                f"panel {j} is visible but empty — hide it with ax.set_visible(False)",
            )

    # --- colour, contrast, bar baselines, mathtext, in-bar labels ---
    _colour_rules(fig, r, vis, boxes, add, where)

    # --- style invariants (style-reference.md) ---
    for j, ax in vis:
        spines = [n for n, s in ax.spines.items() if s.get_visible()]
        if spines:
            add(
                "STYLE",
                f"panel {j}: visible spines {spines} — "
                "call sns.despine(left=True, bottom=True)",
            )
        ticks = ax.xaxis.get_major_ticks()[:1] + ax.yaxis.get_major_ticks()[:1]
        if any(
            tk.tick1line.get_visible() and tk.tick1line.get_markersize() > 0
            for tk in ticks
        ):
            add("STYLE", f"panel {j}: tick marks visible — tick_params(length=0)")
    fonts = {t.get_fontname() for _, t, _, _ in boxes}
    if fonts - {"DejaVu Sans", "STIXGeneral", "DejaVu Sans Mono", "cmr10"}:
        add("STYLE", f"fonts {sorted(fonts)} — expected DejaVu Sans")
    for leg, i in _legends(fig):
        frame = leg.get_frame()
        if not leg.get_frame_on():
            add("STYLE", f"legend ({where(i)}) has no frame — frameon=True")
        elif np.abs(np.array(frame.get_edgecolor()[:3]) - LIGHTGREY).max() > 0.05:
            add("STYLE", f"legend ({where(i)}) edgecolor is not lightgrey")

    w, h = fig.get_size_inches()
    return {"size_in": [round(w, 2), round(h, 2)], "n_axes": len(vis), "issues": issues}


def _check_saves(fig_id):
    out = []
    saves = _saves.get(fig_id, [])
    exts = sorted({Path(str(s["fname"])).suffix.lstrip(".").lower() for s in saves})
    dpis = sorted({s.get("dpi") for s in saves}, key=str)
    if saves and any(s.get("bbox_inches") != "tight" for s in saves):
        out.append(
            {"severity": "STYLE", "message": "savefig without bbox_inches='tight'"}
        )
    if saves and not set(dpis) <= {150, 300}:
        out.append(
            {
                "severity": "STYLE",
                "message": f"savefig dpi {dpis} — use 150 (300 for publication)",
            }
        )
    return exts, dpis, out


_orig_savefig = Figure.savefig
_orig_show = plt.show


def _savefig(self, fname, *args, **kwargs):
    if id(self) not in _inspected:
        _inspected[id(self)] = inspect(self)
        _inspected[id(self)]["fig"] = self
    _saves.setdefault(id(self), []).append({"fname": fname, **kwargs})
    return _orig_savefig(self, fname, *args, **kwargs)


def _show(*args, **kwargs):
    for num in plt.get_fignums():
        fig = plt.figure(num)
        if id(fig) not in _inspected:
            _inspected[id(fig)] = inspect(fig)
            _inspected[id(fig)]["fig"] = fig


def run_script(path):
    """Run a chart script as __main__, inspecting figures as it saves them.

    Returns the error text if the script failed, else None.
    """
    logging.getLogger("matplotlib.font_manager").setLevel(logging.ERROR)
    Figure.savefig = _savefig
    plt.show = _show
    script = Path(path).resolve()
    sys.argv = [str(script)]
    sys.path.insert(0, str(script.parent))
    run_error = None
    try:
        runpy.run_path(str(script), run_name="__main__")
    except SystemExit:
        pass
    except Exception as e:  # report instead of crashing the checker
        run_error = f"{type(e).__name__}: {e}"
    _show()  # inspect any figure that was never saved
    return run_error


def collect_reports(keep_figs=False):
    """One report per inspected figure, with the savefig checks folded in."""
    reports = []
    for fid, rep in _inspected.items():
        rep = dict(rep)
        fig = rep["fig"] if keep_figs else rep.pop("fig")
        exts, dpis, save_issues = _check_saves(fid)
        names = sorted({Path(str(s["fname"])).name for s in _saves.get(fid, [])})
        rep["issues"] = rep["issues"] + save_issues
        rep.update({"saved_as": names, "formats": exts, "dpi": dpis})
        reports.append(rep)
        if not keep_figs:
            plt.close(fig)
    return reports


def print_report(run_error, reports):
    if run_error:
        print(f"Script failed: {run_error}")
    if not reports:
        print("No figures were created.")
    for rep in reports:
        name = ", ".join(rep["saved_as"]) or "(unsaved figure)"
        print(
            f"{name}  {rep['size_in'][0]}x{rep['size_in'][1]} in, "
            f"{rep['n_axes']} panel(s), dpi={rep['dpi']}"
        )
        if not rep["issues"]:
            print(
                "  OK — no overlaps, collisions, colour or axis problems, "
                "or style drift found"
            )
        for i in rep["issues"]:
            print(f"  {i['severity']:<5} {i['message']}")


def with_script_deps(path):
    """Start again with the packages the chart script itself asks for.

    A chart script names its packages in a PEP 723 header, and `uv run` on this
    file installs only this file's. Without uv, or without a header, carry on.
    """
    block = re.search(r"(?m)^# /// script\n((?:^#.*\n)+?)^# ///$", _read(path))
    uv = shutil.which("uv")
    if not block or not uv or os.environ.get("CHECK_FIGURE_DEPS"):
        return
    toml = "\n".join(line[2:] for line in block[1].splitlines())
    try:
        wanted = tomllib.loads(toml).get("dependencies", [])
    except tomllib.TOMLDecodeError:
        return
    extra = [
        d for d in wanted if not re.match(r"(matplotlib|seaborn|numpy|pandas)\b", d)
    ]
    if not extra:
        return
    base = ["matplotlib", "seaborn", "numpy", "pandas", "pillow", *extra]
    withs = [part for d in base for part in ("--with", d)]
    os.environ["CHECK_FIGURE_DEPS"] = "1"
    os.execv(uv, [uv, "run", "--no-project", *withs, "python", *sys.argv])


def _read(path):
    try:
        return Path(path).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return ""


def main():
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("script")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()
    with_script_deps(args.script)

    run_error = run_script(args.script)
    reports = collect_reports()
    n_err = sum(i["severity"] == "ERROR" for r in reports for i in r["issues"])
    if args.json:
        result = {
            "script": Path(args.script).name,
            "run_error": run_error,
            "figures": reports,
            "issues": [i for r in reports for i in r["issues"]],
            "errors": n_err,
        }
        print(json.dumps(result, indent=2))
    else:
        print_report(run_error, reports)
    sys.exit(1 if (n_err or run_error) else 0)


if __name__ == "__main__":
    main()
