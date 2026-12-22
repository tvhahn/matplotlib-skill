# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "pandas"]
# ///
"""Tile-grid map of area charts: coal led in 31 states in 1990 and in nine by 2024.

Use when: every region has its own time series or mix, and place matters. The tiles keep
    the rough geography, and every region gets the same room.
Avoid when: the exact position or area matters (draw the map), or readers will not know
    the region codes.
Technique: one GridSpec for the whole page, with each chart placed by a (column, row)
    dictionary; a large copy of the same chart as the key, labelled directly; greys for
    fossil fuels and hues for the rest, so that one boundary can be read from far away;
    lightness runs coal, hydro, nuclear, gas, solar, so that greyscale still works.
Adapt: replace GRID with a tile layout of your regions, then SOURCES with your parts in
    a stacking order that puts the story on the baseline.

After a tile-grid map by @erindataviz ("Where are Americans born?", 2022): the form is
hers, the data and the design here are not.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
from matplotlib import font_manager as fm

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams.update(
    {"font.family": ["Source Sans 3", "DejaVu Sans"], "pdf.fonttype": 42}
)
GROUND, INK, SOFT = "#f1f4f5", "#1b1e21", "#5f6a72"

# Bottom to top. Fuels that burn are greys, so the coloured part is everything else.
SOURCES = {
    "coal": ("Coal", "#1d1c1c"),
    "oil": ("Oil", "#6d6763"),
    "gas": ("Gas", "#b5aea7"),
    "nuclear": ("Nuclear", "#c574a9"),
    "hydro": ("Hydro", "#164a7d"),
    "wind": ("Wind", "#58b0bd"),
    "solar": ("Solar", "#f7bd1b"),
    "other": ("Other", "#7d9b52"),
}
GRID = """
.. .. .. .. .. .. .. .. .. .. ME
.. .. .. .. .. .. .. .. .. VT NH
WA ID MT ND MN IL WI MI NY RI MA
OR NV WY SD IA IN OH PA NJ CT ..
CA UT CO NE MO KY WV VA MD DE ..
.. AZ NM KS AR TN NC SC .. .. ..
AK .. .. OK LA MS AL GA .. .. ..
HI .. .. TX .. .. .. .. FL .. ..
"""

df = pd.read_csv(ROOT / "data/raw/atlas/state-tiles.csv").set_index(["state", "year"])
# Pumped storage uses more than it makes and a few small series dip below zero: leave
# the first out and hold the rest at zero, so that the parts add up to one.
mix = df[list(SOURCES)].clip(lower=0)
share = mix.div(mix.sum(axis=1), axis=0)
leader = share.idxmax(axis=1).unstack("year").drop(index=["US", "DC"])
first, last = leader.columns.min(), leader.columns.max()
n_then, n_now = (leader[first] == "coal").sum(), (leader[last] == "coal").sum()
WORDS = "zero one two three four five six seven eight nine ten".split()


def area(ax, state, lw=0.35):
    """One region: shares stacked to 1, no frame, no ticks."""
    s = share.loc[state]
    ax.stackplot(
        s.index,
        s.T.values,
        colors=[c for _, c in SOURCES.values()],
        edgecolor=GROUND,
        linewidth=lw,
    )
    ax.set(xlim=(first, last), ylim=(0, 1), xticks=[], yticks=[])
    ax.spines[:].set_visible(False)


def frame(ax, x, y, w, h, gap=3.2):
    """Outline a box of the axes from a few points outside it."""
    box = ax.transAxes.transform([(x, y), (x + w, y + h)])
    px = gap * fig.dpi / 72
    (x0, y0), (x1, y1) = ax.transAxes.inverted().transform([box[0] - px, box[1] + px])
    ax.add_patch(
        plt.Rectangle(
            (x0, y0),
            x1 - x0,
            y1 - y0,
            transform=ax.transAxes,
            fc="none",
            ec=INK,
            lw=1.8,
            clip_on=False,
            joinstyle="miter",
        )
    )


fig = plt.figure(figsize=(13, 11.4), facecolor=GROUND)
gs = fig.add_gridspec(
    8, 11, left=0.04, right=0.972, top=0.862, bottom=0.05, wspace=0.15, hspace=0.38
)

tiles = {}
for r, row in enumerate(GRID.split("\n")[1:-1]):
    for c, state in enumerate(row.split()):
        if state == "..":
            continue
        ax = tiles[state] = fig.add_subplot(gs[r, c])
        area(ax, state)
        top = leader.loc[state, last]
        coal = top == "coal"
        ax.text(0, 1.09, state, transform=ax.transAxes, size=11, weight=600, color=INK)
        label = f"{SOURCES[top][0]} {share.loc[(state, last), top]:.0%}"
        kw = dict(color=INK, weight=600) if coal else dict(color=SOFT)
        ax.text(1, 1.095, label, size=8.5, ha="right", transform=ax.transAxes, **kw)
        if coal:  # the nine: a frame, held off the tile so that it shows on black
            frame(ax, 0, 0, 1, 1)

# The key is the same chart at five times the size, with everything named once.
spot = gs[0:2, 0:4].get_position(fig)
key = fig.add_axes((spot.x0, spot.y0 + 0.032, spot.width, spot.height - 0.032))
area(key, "US", lw=0.8)
key.set_xticks([first, 2000, 2010, last])
key.set_yticks([0, 0.5, 1], ["0", "50", "100%"])
key.tick_params(length=0, labelsize=9.5, labelcolor=SOFT, pad=5)
key.text(
    0, 1.03, "United States", transform=key.transAxes, size=13, weight=600, color=INK
)

now = share.loc[("US", last)]
mid = now.cumsum() - now / 2
y = mid.to_numpy().copy()
for _ in range(200):  # push labels apart until each has a line of its own
    for i in range(len(y) - 1):
        lap = 0.115 - (y[i + 1] - y[i])
        if lap > 0:
            y[i], y[i + 1] = y[i] - lap / 2, y[i + 1] + lap / 2
for (k, (name, color)), yy in zip(SOURCES.items(), y):
    key.plot(
        [last + 0.15, last + 1.0, last + 1.6],
        [mid[k], yy, yy],
        color=color,
        lw=1.6,
        clip_on=False,
        solid_capstyle="butt",
    )
    key.text(last + 2.0, yy, name, size=10.5, color=INK, va="center", weight=600)
    pct = f"{now[k]:.0%}" if now[k] >= 0.005 else "<1%"
    key.text(last + 9.6, yy, pct, size=10.5, color=INK, va="center", ha="right")

how = fig.add_axes((0.505, spot.y0, 0.225, spot.height), xlim=(0, 1), ylim=(0, 1))
how.axis("off")
how.text(0, 1.03, "How to read a tile", size=13, weight=600, color=INK)
text = (
    f"The left edge is {first}, the right edge is {last}. Height is\n"
    "the share of the electricity generated in the state.\n"
    f"Greys are fossil fuels. The words above name the\nlargest source in {last}, "
    "which can be well under half."
)
how.text(0, 0.94, text, size=10.5, color=SOFT, va="top", linespacing=1.12)
how.add_patch(plt.Rectangle((0.016, 0.27), 0.061, 0.1, fc=SOURCES["coal"][1]))
frame(how, 0.016, 0.27, 0.061, 0.1)
text = f"Coal was still the largest source in {last}"
how.text(0.127, 0.32, text, size=10.5, color=INK, va="center", weight=600)

# The one cliff that a reader will ask about, tied to the tile that it belongs to.
nuclear = share.loc["VT", "nuclear"]
assert nuclear[2014] > 0.7 and nuclear[2015] == 0
line = dict(arrowstyle="-", color=INK, lw=0.7, shrinkA=3, shrinkB=0)
note = "Vermont’s only\nreactor closed at\nthe end of 2014"
kw = dict(size=9.5, color=INK, ha="right", va="center", linespacing=1)
end, start = (2014.5, 0.3), (-0.16, 0.3)
tiles["VT"].annotate(
    note, end, start, textcoords="axes fraction", arrowprops=line, **kw
)
tiles["VT"].plot(*end, "o", ms=4, color=INK)

title = f"In {first}, coal led in {n_then} states. By {last}, in {WORDS[n_now]}."
fig.text(0.04, 0.945, title, size=32, weight=700, color=INK)
subtitle = f"Where each state’s electricity came from, {first} to {last}"
fig.text(0.04, 0.915, subtitle, size=14.5, color=SOFT)
source = (
    "Data: US Energy Information Administration, net generation by state and source. "
    "Pumped storage is left out. Other is mostly wood, waste and geothermal."
)
fig.text(0.04, 0.014, source, size=9, color=SOFT)

for ext in ("png", "pdf"):
    fig.savefig(ROOT / f"figures/state-tiles.{ext}", dpi=150, facecolor=GROUND)
