# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Streamgraph: eleven names have ever ranked first for US girls; none matched Mary.

Use when: a dozen or so series rise and fall over a long run, and the reader
    should feel the turns of fashion more than read off values.
Avoid when: the exact level of one series matters (lines), or the total does
    (a stacked area with a flat base).
Technique: a low-wiggle baseline computed by hand; names warped to fill their
    own stream, letter by letter, by bending the vertices of a TextPath; a
    ribbon underneath that says who was first in each year.
Adapt: ORDER (biggest series in the middle, late arrivals outside) and PAINT
    (neighbours in ORDER need different lightness).
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.font_manager import FontProperties
from matplotlib.patches import PathPatch
from matplotlib.path import Path as Shape
from matplotlib.textpath import TextPath

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
SERIF = ["Source Serif 4 Display", "DejaVu Serif"]
LETTERS = FontProperties(family=["Source Sans 3", "DejaVu Sans"], weight="bold")

GROUND, INK, QUIET = "#f1f3f0", "#20262b", "#5f6a6e"
ORDER = [
    "Emma",
    "Sophia",
    "Ashley",
    "Jennifer",
    "Linda",
    "Mary",
    "Lisa",
    "Jessica",
    "Emily",
    "Isabella",
    "Olivia",
]  # bottom to top
PAINT = {
    "Mary": "#25354a",
    "Linda": "#c94f5d",
    "Lisa": "#e79a3c",
    "Jennifer": "#f0c24b",
    "Jessica": "#8a3a5f",
    "Ashley": "#1f6f6b",
    "Emily": "#86b6c9",
    "Emma": "#d9714a",
    "Isabella": "#4b7a4f",
    "Sophia": "#e3a8a0",
    "Olivia": "#b3b954",
}
DARK_TEXT = {"Lisa", "Jennifer", "Emily", "Sophia", "Olivia"}

df = pd.read_csv(ROOT / "data/raw/atlas/streamgraph.csv")
df["rate"] = 1000 * df["girls"] / df["all_girls"]
rate = df.pivot(index="year", columns="name", values="rate").fillna(0)[ORDER]


def through(v, per_year=28):
    """Monotone cubic through every yearly value: round edges, no smoothing."""
    d = np.diff(v)
    pair = d[:-1] * d[1:]
    m = np.zeros_like(v)  # flat at peaks, harmonic mean of the slopes elsewhere
    np.divide(2 * pair, d[:-1] + d[1:], out=m[1:-1], where=pair > 0)
    t = np.arange((len(v) - 1) * per_year + 1) / per_year
    i = np.minimum(t.astype(int), len(v) - 2)
    t = t - i
    ease = t * t * (3 - 2 * t)
    return v[i] + d[i] * ease + m[i] * t * (1 - t) ** 2 - m[i + 1] * t * t * (1 - t)


def calmed(a, years=3):
    """Gaussian average, used to place letters and never to draw the data."""
    n = int(4 * years * 28)
    g = np.exp(-0.5 * (np.arange(-n, n + 1) / (years * 28)) ** 2)
    return np.convolve(np.pad(a, n, mode="edge"), g / g.sum(), mode="valid")


thick = np.array([through(rate[n].to_numpy()) for n in ORDER])
year = np.linspace(rate.index[0], rate.index[-1], thick.shape[1])
# Byron and Wattenberg's baseline: it keeps the streams' slopes small.
k = np.arange(len(ORDER))[:, None]
base = -((len(ORDER) - 0.5 - k) * thick).sum(axis=0) / len(ORDER)
edges = base + np.vstack([np.zeros_like(year), thick.cumsum(axis=0)])

fig = plt.figure(figsize=(14, 9), facecolor=GROUND)
BOX = [0.035, 0.155, 0.93, 0.652]
ax = fig.add_axes(BOX)
ax.set(xlim=(year[0], year[-1]), ylim=(edges.min() - 1, edges.max() + 1))
ax.axis("off")
# Inches per data unit, needed to keep letters in proportion.
IN_X = BOX[2] * fig.get_figwidth() / np.ptp(ax.get_xlim())
IN_Y = BOX[3] * fig.get_figheight() / np.ptp(ax.get_ylim())

for i, name in enumerate(ORDER):
    ax.fill_between(year, edges[i], edges[i + 1], color=PAINT[name], ec=GROUND, lw=0.9)


def pour(name, i, span=(1881, 2023)):
    """Bend a word so that it fills stream i and swells with it.

    fill: letter height as a share of the stream's own width, tried from small up.
    room: the tallest letter that stays inside the banks at each year.
    run:  distance along the stream measured in letter heights, so one step of
          run is wide where letters are tall and narrow where they are small.
    """
    word = TextPath((0, 0), name.upper(), size=1, prop=LETTERS)
    (u0, v0), (u1, v1) = word.vertices.min(axis=0), word.vertices.max(axis=0)
    aspect = (u1 - u0) / (v1 - v0) * 1.05
    # Letters follow a calmer version of the stream, so one odd year cannot
    # crumple them; `room` is what is then left between them and the bank.
    middle = (edges[i] + edges[i + 1]) / 2
    calm, axis = calmed(thick[i]), calmed(middle)
    room = 0.9 * thick[i] - 2 * np.abs(axis - middle)
    lo, hi = np.searchsorted(year, span)
    best = (0, None)
    for fill in np.arange(0.3, 0.82, 0.02):
        height = np.maximum(fill * calm, 1e-3)
        # Letters are as wide as they are tall here, so distance is 1 / height.
        run = np.cumsum(np.gradient(year) * IN_X / (height * IN_Y))
        stop = np.searchsorted(run, run + aspect)
        for a in range(lo, hi, 8):
            b = stop[a]
            if b < hi and (height[a:b] <= room[a:b]).all():
                best = max(best, (height[a:b].min(), (a, fill)))
    a, fill = best[1]
    run = np.cumsum(np.gradient(year) * IN_X / (np.maximum(fill * calm, 1e-3) * IN_Y))
    x = np.interp(run[a] + (word.vertices[:, 0] - u0) / (u1 - u0) * aspect, run, year)
    v = (word.vertices[:, 1] - v0) / (v1 - v0) - 0.5
    y = np.interp(x, year, axis) + v * fill * np.interp(x, year, calm)
    ink = INK if name in DARK_TEXT else "white"
    ax.add_patch(PathPatch(Shape(np.c_[x, y], word.codes), fc=ink, lw=0))


for i, name in enumerate(ORDER):
    if name == "Emma":  # the one name with two lives: labelled in both
        pour(name, i, span=(1881, 1915))
    pour(name, i, span=(1990, 2023) if name == "Emma" else (1881, 2023))

# Who was first in each year, as a ribbon that doubles as the time axis.
first = rate.idxmax(axis=1)
strip = fig.add_axes([BOX[0], 0.094, BOX[2], 0.03], sharex=ax)
reign = (first != first.shift()).cumsum()  # one number per unbroken run at the top
for _, years in first.groupby(reign):
    name, n = years.iloc[0], len(years)
    lo, hi = np.clip([years.index[0] - 0.5, years.index[-1] + 0.5], year[0], year[-1])
    strip.bar(lo, 1, width=hi - lo, align="edge", color=PAINT[name])
    if n > 4:  # shorter runs are too narrow for a word
        ink = INK if name in DARK_TEXT else "white"
        look = dict(fontsize=10, weight="semibold", color=ink)
        strip.text((lo + hi) / 2, 0.47, name, ha="center", va="center", **look)
strip.set_ylim(0, 1)
strip.axis("off")
for x in range(1880, 2021, 20):
    strip.annotate(
        str(x),
        (x, 0),
        (0, -5),
        textcoords="offset points",
        va="top",
        ha="left" if x == 1880 else "center",
        fontsize=12,
        color=QUIET,
    )
strip.text(
    1880, 1.35, "Ranked first in each year", fontsize=12, color=INK, weight="semibold"
)

# Two numbers carry the change: the first leader and the latest one.
y0, y1 = rate.index[[0, -1]]
for x, ha, year_, y in [(1897, "left", y0, 40), (2024, "right", y1, 43)]:
    leader = first[year_]
    ax.text(
        x,
        y,
        f"{rate.loc[year_, leader]:.0f} in every 1,000",
        ha=ha,
        fontsize=17,
        weight="bold",
        color=INK,
        va="bottom",
    )
    ax.text(
        x,
        y - 1,
        f"girls were named {leader} in {year_}",
        ha=ha,
        fontsize=12.5,
        color=QUIET,
        va="top",
    )

# A scale bar stands in for a y axis, which a streamgraph cannot have.
ax.plot([1916, 1916], [-60, -40], color=INK, lw=1.6, solid_capstyle="butt")
ax.text(
    1917.2,
    -50,
    "20 girls in\nevery 1,000",
    va="center",
    fontsize=11.5,
    color=INK,
    linespacing=0.95,
)

fig.text(
    0.035,
    0.952,
    "Only eleven girls’ names have ever been number one",
    family=SERIF,
    weight="semibold",
    fontsize=38,
    color=INK,
    va="top",
)
fig.text(
    0.036,
    0.866,
    f"Every name that has ranked first among girls born in the United States, {y0} to "
    f"{y1}. The top name went to {rate.loc[y0].max():.0f} girls in 1,000 in {y0} and "
    f"to {rate.loc[y1].max():.0f} in {y1}.",
    fontsize=14,
    color=QUIET,
    va="top",
)
fig.text(
    0.035,
    0.022,
    "Source: US Social Security Administration, names given to five or more girls in a "
    "year. Many people born before 1937 never applied for a card and are not counted.",
    fontsize=9,
    color=QUIET,
)

out = ROOT / "figures"
out.mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(out / f"streamgraph.{ext}", dpi=150, facecolor=GROUND)
