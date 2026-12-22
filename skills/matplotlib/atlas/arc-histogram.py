# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Arc histogram: New York's loud hours run from 8 pm to 2 am, in one piece

Use when: the variable goes round (hour, compass bearing, month) and the busy part
    crosses the point where a straight axis would have to be cut.
Avoid when: nothing happens at the seam. A straight histogram is easier to read.
Technique: bars are plain rectangles stood on the circle with one rotation each, so
    they keep the same width from foot to top and length stays the only signal (the
    wedges of a polar bar chart grow with radius); circular gridlines as the value
    axis; the straight version drawn small in the middle, as the argument.
Adapt: BIN and the angle map in `spoke`, then INNER, the empty radius that the
    title and the inset need.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.patches import Arc, Circle, PathPatch, Rectangle
from matplotlib.path import Path as Path2D
from matplotlib.textpath import TextPath
from matplotlib.transforms import Affine2D

ROOT = Path(__file__).resolve().parents[3]
for ttf in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(ttf)
plt.rcParams.update(
    {"font.family": ["Source Sans 3", "DejaVu Sans"], "pdf.fonttype": 42}
)

GROUND, INK, QUIET, RULE = "#16212f", "#f2efe6", "#9fb0c0", "#33465a"
LIT, DIM = "#f3cf73", "#5d7388"  # lamplight for the six loud hours
BIN = 15  # minutes
INNER, REACH = 0.86, 1.10  # radius of the baseline; length of the tallest bar

df = pd.read_csv(ROOT / "data/raw/atlas/arc-histogram.csv")
counts = df.groupby(df["minute"] // BIN)["complaints"].sum().to_numpy() / 365
hours = (np.arange(len(counts)) + 0.5) * BIN / 60  # middle of each bin
unit = REACH / counts.max()
night = (hours >= 20) | (hours < 2)
share = counts[night].sum() / counts.sum()
print(
    f"{df['complaints'].sum():,} complaints; 8 pm to 2 am {share:.1%}; peak "
    f"{hours[counts.argmax()]:.2f} h with {counts.max():.0f} a night"
)


def spoke(hour):
    """Clockwise angle in degrees from the top, midnight up."""
    return hour * 15.0


def bar_colour(h):
    return LIT if (h >= 20 or h < 2) else DIM


def around(hour, radius, words, size, colour):
    """Bend a string onto the circle, centred on an hour.

    The outline is bent, not the letters turned one by one: x along the line of type
    becomes angle and y becomes radius, so baseline and kerning stay as designed."""
    prop = font_manager.FontProperties(family="Source Sans 3", size=size)
    path = TextPath((0, 0), words, prop=prop)
    x, y = path.vertices.T / 72 / inches  # points to data units
    x -= (x.min() + x.max()) / 2
    low = 90 < spoke(hour) % 360 < 270  # lower half: run the other way, stay upright
    a = np.radians(spoke(hour)) + (-x if low else x) / radius
    r = radius - y if low else radius + y
    bent = Path2D(np.column_stack([r * np.sin(a), r * np.cos(a)]), path.codes)
    ax.add_patch(PathPatch(bent, fc=colour, lw=0))


fig = plt.figure(figsize=(9, 10), facecolor=GROUND)
ax = fig.add_axes([0, 0, 1, 1], facecolor="none")
# The tall bars lean left, so the circle sits right of the middle and can be larger.
left, right, foot = -2.14, 1.67, -1.33
inches = 9 / (right - left)  # inches of page per data unit
ax.set(xlim=(left, right), ylim=(foot, foot + 10 / inches))
ax.axis("off")

# Gridlines only where the tall bars are, from 6 pm round to 3 am.
for level in (20, 30, 40):
    r = INNER + level * unit
    ax.add_patch(Arc((0, 0), 2 * r, 2 * r, theta1=45, theta2=180, ec=RULE, lw=0.8))
width = 2 * np.pi * INNER / len(counts) * 0.74
for h, c in zip(hours, counts):
    ax.add_patch(
        Rectangle(
            (-width / 2, INNER),
            width,
            c * unit,
            lw=0,
            color=bar_colour(h),
            transform=Affine2D().rotate_deg(-spoke(h)) + ax.transData,
        )
    )
ax.add_patch(Circle((0, 0), INNER, fc="none", ec=INK, lw=1.0))

names = {
    0: "midnight", 3: "3 am", 6: "6 am", 9: "9 am", 12: "noon", 15: "3 pm", 18: "6 pm",
    21: "9 pm",
}  # fmt: skip
for h, word in names.items():
    low = 6 < h < 18
    around(h, INNER - (0.05 if low else 0.10), word, 12.5, INK if h == 0 else QUIET)
for level in (20, 30, 40):
    ax.text(
        -INNER - level * unit, -0.035, level, fontsize=10.5, color=QUIET, ha="center",
        va="top",
    )  # fmt: skip
ax.text(
    -1.96, -0.135, "complaints per\nquarter hour,\naverage day",
    fontsize=10.5, color=QUIET, ha="left", va="top", linespacing=1.1,
)  # fmt: skip

# --- the straight version, small, as the argument for the round one
left, right, foot, tall = -0.53, 0.53, -0.20, 0.34
step = (right - left) / len(counts)
for k, (h, c) in enumerate(zip(hours, counts)):
    ax.add_patch(
        Rectangle(
            (left + k * step, foot),
            step * 0.74,
            c / counts.max() * tall,
            lw=0,
            color=bar_colour(h),
        )
    )
ax.plot([left, right], [foot, foot], color=INK, lw=0.8)
for x, word, ha in (
    (left, "midnight", "left"),
    (0, "noon", "center"),
    (right, "midnight", "right"),
):
    ax.text(x, foot - 0.035, word, fontsize=9.5, color=QUIET, ha=ha, va="top")
ax.text(
    0, 0.36, "A straight axis cuts\nthe same night in two", fontsize=13, color=INK,
    ha="center", va="center", linespacing=1.1,
)  # fmt: skip

# --- the 10 pm step
before, after = counts[hours < 22][-1], counts[hours > 22][0]
a = np.radians(spoke(22 + BIN / 120))
tip = (INNER + after * unit + 0.015) * np.array([np.sin(a), np.cos(a)])
ax.annotate(
    f"At 10 pm, when night\nnoise limits begin,\n"
    f"complaints jump by {after / before - 1:.0%}",
    tip,
    (-1.96, 1.84),
    fontsize=12.5,
    color=INK,
    va="center",
    linespacing=1.1,
    arrowprops=dict(
        arrowstyle="-",
        color=INK,
        lw=0.8,
        shrinkA=4,
        shrinkB=1,
        connectionstyle="angle,angleA=0,angleB=90,rad=0",
    ),
)

# --- words
fig.text(
    0.047, 0.921, "New York\u2019s loud hours straddle midnight", color=INK,
    fontsize=33, family=["Source Serif 4 Display", "DejaVu Serif"], weight="semibold",
)  # fmt: skip
fig.text(
    0.047,
    0.905,
    f"The six hours from 8 pm to 2 am bring {share:.0%} of the "
    f"{df['complaints'].sum():,} complaints about loud\nmusic and parties that "
    "the city\u2019s "
    "311 line took in 2025.",
    color=QUIET,
    fontsize=13.5,
    va="top",
    linespacing=1.12,
)
fig.text(
    0.047,
    0.026,
    'Data: NYC Open Data, 311 Service Requests, descriptor "Loud Music/Party", '
    "by time the complaint was opened.",
    color=QUIET,
    fontsize=8.5,
)

(ROOT / "figures").mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(ROOT / f"figures/arc-histogram.{ext}", dpi=150, facecolor=GROUND)
