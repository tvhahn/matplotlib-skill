# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Spotlight stack: UK coal power fell from 39% in 2012 to under 1% in 2024.

Use when: a stacked total has one stretch of time that is the whole story, and
    the years around it are needed only as context.
Avoid when: readers must compare the middle layers exactly (use small multiples
    of lines), when no single window matters more than the rest, or when the
    window starts on an odd year and nothing on the figure says so.
Technique: draw the same stack twice, once in muted slate and once in a hot
    ramp cut to the window; put the layer the story is about on the flat
    baseline; let the stack bleed off the page and label it on its cut face.
Adapt: WINDOW and ORDER first (the subject goes first, at the bottom), then the
    two hero numbers.

The two-palette idea is from Nicolas P. Rougier, "Scientific Visualization:
Python + Matplotlib" (stacked-plots.py, BSD licence).
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.colors import LinearSegmentedColormap

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
SERIF = ["Source Serif 4 Display", "DejaVu Serif"]

GROUND, INK, QUIET = "#f3f6f7", "#1d272c", "#56666e"
WINDOW = (2012, 2024)
ORDER = ["coal", "oil", "gas", "nuclear", "biofuel", "hydro", "solar", "wind"]
# Slate stays dark and hot stays bright, so the window also shows in greyscale.
SLATE = LinearSegmentedColormap.from_list("slate", ["#1d272d", "#51666f", "#aebdc4"])
HOT = LinearSegmentedColormap.from_list(
    "hot", ["#c4170f", "#ee6a35", "#f7a05e", "#fbc79a", "#fde3c8"]
)
WIND = "#ffd21f"  # the layer that grew: the one clear yellow in the window

df = pd.read_csv(ROOT / "data/raw/atlas/spotlight-stack.csv", index_col="year")
layers = df[ORDER].fillna(0)  # biofuel is unrecorded before 1990
tops = layers.cumsum(axis=1)
bottoms = tops - layers
start, end = WINDOW
share = 100 * df["coal"] / df["total"]

fig = plt.figure(figsize=(12, 7.6), facecolor=GROUND)
ax = fig.add_axes([0, 0.105, 0.815, 0.895])  # bleeds off the left and top edges
ax.set(xlim=(1985, end), ylim=(0, 605))
ax.axis("off")

inside = df.index.to_series().between(start, end)
for i, name in enumerate(ORDER):
    pos = i / (len(ORDER) - 1)
    hot = WIND if name == "wind" else HOT(pos)
    lo, hi = bottoms[name], tops[name]
    ax.fill_between(df.index, lo, hi, color=SLATE(pos), ec=GROUND, lw=0.5)
    ax.fill_between(df.index[inside], lo[inside], hi[inside], color=hot, lw=0)
    ax.plot(df.index[inside], hi[inside], color=INK, lw=0.6)

# The scale sits inside the stack, so no axis competes with the picture.
for y in (100, 200):
    ax.plot([1985, start], [y, y], color="white", lw=0.6, alpha=0.3)
    ax.text(
        start - 0.3, y - 4, f"{y} TWh", color="white", fontsize=10, ha="right", va="top"
    )
for x in (1990, 1995, 2000, 2005, start, end):
    bold = x in WINDOW
    ax.annotate(
        str(x),
        (x, 0),
        (0, -8),
        textcoords="offset points",
        ha="center",
        va="top",
        fontsize=12,
        color=INK if bold else QUIET,
        weight="bold" if bold else "normal",
        annotation_clip=False,
    )

# A gap of bare ground parts the two palettes.
ax.plot([start, start], [0, tops.loc[start].max()], color=GROUND, lw=5)

for name, year in [("Coal", 1990), ("Gas", 2004), ("Nuclear", 1998.5)]:
    key = name.lower()
    y = np.interp(year, df.index, (tops[key] + bottoms[key]) / 2)
    y = 70 if name == "Coal" else y  # clear of the 100 TWh line
    ax.text(year, y, name, color="white", fontsize=17, ha="center", va="center")
ax.text(
    1990,
    48,
    f"{share[1990]:.0f}% of electricity in 1990",
    color="white",
    fontsize=12,
    ha="center",
    va="center",
)
y = (tops.loc[2021, "wind"] + bottoms.loc[2021, "wind"]) / 2
ax.text(
    2021.2, y, "Wind", color=INK, fontsize=21, weight="bold", ha="center", va="center"
)
ax.text(start + 0.35, 30, "Coal", color="white", fontsize=21, weight="bold")

# Hero numbers stand on the two edges of the window.
for x, note in [
    # 2012 was a high year for coal, so the note also gives the year before.
    (start, f"in {start}, a high year:\n{start - 1} was {share[start - 1]:.0f}%"),
    (end, "in 2024, the year the\nlast coal station shut"),
]:
    top = tops.loc[x].max() + 10
    ax.plot([x, x], [0, top], color=INK, lw=1.1, ls=(0, (4, 3)), clip_on=False)
    value = f"{share[x]:.0f}%" if share[x] >= 1 else f"{share[x]:.1f}%"
    ax.annotate(
        value,
        (x, top),
        (-1, 35),
        textcoords="offset points",
        fontsize=40,
        weight="bold",
        color=HOT(0.0),
        va="bottom",
        annotation_clip=False,
    )
    ax.annotate(
        note,
        (x, top),
        (1, 3),
        textcoords="offset points",
        fontsize=12.5,
        color=INK,
        va="bottom",
        linespacing=0.95,
        annotation_clip=False,
    )

# Labels sit on the cut face at the right. Thin layers are pushed apart.
mid = ((tops.loc[end] + bottoms.loc[end]) / 2).to_numpy()
label_y = mid.copy()
for i in range(1, len(label_y)):
    label_y[i] = max(label_y[i], label_y[i - 1] + 20)
for i, name in enumerate(ORDER):
    ax.plot(
        [end + 0.15, end + 0.55, end + 0.95],
        [mid[i], mid[i], label_y[i]],
        color=QUIET,
        lw=0.6,
        clip_on=False,
    )
    main = dict(
        va="center",
        fontsize=12.5,
        color=INK,
        clip_on=False,
        weight="bold" if name in ("coal", "wind") else "normal",
    )
    ax.text(end + 1.15, label_y[i], name.capitalize(), **main)
    a, b = df.loc[start, name], df.loc[end, name]
    ax.text(end + 6.1, label_y[i], f"{a:.0f} → {b:.0f}", ha="right", **main)
ax.text(
    end + 6.1,
    label_y[-1] + 21,
    f"TWh, {start} → {end}",
    ha="right",
    fontsize=10.5,
    color=QUIET,
    clip_on=False,
)

fig.text(
    0.035,
    0.925,
    "UK coal fell from 39% of electricity to under 1% in twelve years",
    family=SERIF,
    weight="semibold",
    fontsize=30,
    color=INK,
    va="center",
)
gas = df["gas"]
fig.text(
    0.036,
    0.858,
    "Electricity generated in the United Kingdom by source, "
    f"{df.index[0]} to {df.index[-1]}.\nGas filled part of the gap at first: "
    f"{gas[start]:.0f} TWh in {start}, {gas[2016]:.0f} in 2016.\n"
    "Since then wind has grown and total output has fallen.",
    fontsize=14,
    color=QUIET,
    va="top",
    linespacing=1.12,
)
fig.text(
    0.036,
    0.028,
    "Source: Our World in Data (Ember; Energy Institute), "
    "CC BY 4.0. Yearly totals. Imports not shown.",
    fontsize=9,
    color=QUIET,
)

out = ROOT / "figures"
out.mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(out / f"spotlight-stack.{ext}", dpi=150, facecolor=GROUND)
