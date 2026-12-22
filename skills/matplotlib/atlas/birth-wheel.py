# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Polar year wheel: US births fall by a fifth to two fifths on the big holidays.

Use when: one value per calendar day, and the story is where in the year it breaks.
Avoid when: readers must compare exact values, or the data has no yearly cycle; a
    line on a straight time axis is easier to measure.
Technique: 366 wedges drawn as one PolyCollection in plain x/y (no polar axes, so
    text and leaders are easy); text bent along a circle by moving the vertices of a
    TextPath (after N. P. Rougier, text-polar.py, BSD); radius starts at a true zero.
Adapt: change `ratio` to your own daily value and `NOTES` to your own dates; keep the
    zero baseline at R0, or the notches will exaggerate. Measure a holiday that moves
    on the holiday itself: averaged by calendar date, Thanksgiving's 40% dip looks
    like 9%.
Costs: the true zero makes the 5% seasonal wave shallow, so colour carries it; in
    greyscale the two ramps look alike and the 100% ring alone tells above from below.
Cause: Jacobson, Kogelnik and Royer, "Holiday, Just One Day Out of Life" (NBER working
    paper 27326, 2020): in California caesareans are about half of the holiday dip, and
    the missing births move to the days and weeks around the holiday.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm
from matplotlib.collections import PolyCollection
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.patches import PathPatch
from matplotlib.path import Path as MplPath
from matplotlib.textpath import TextPath

ROOT = Path(__file__).resolve().parents[3]
FONTS = Path(__file__).resolve().parents[1] / "fonts"
for f in FONTS.glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams["pdf.fonttype"] = 42

INK, QUIET, FAINT = "#22303A", "#5C6B75", "#C9D2D8"
# The pink and blue of the striped blanket US hospitals wrap newborns in.
BLUE, PINK = "#1B5478", "#B3264D"
LESS = LinearSegmentedColormap.from_list("less", ["#0F3A56", "#2F7396", "#B5D3DF"])
MORE = LinearSegmentedColormap.from_list("more", ["#F6CCD3", "#DE6E87", "#A81E45"])


def tint(share):
    """Two ramps that meet, but do not blend, at a normal day: the sign stays clear."""
    share = np.asarray(share)[..., None]
    less, more = LESS((share - 0.80) / 0.20), MORE((share - 1.0) / 0.10)
    return np.where(share[..., None] < 1, less, more)[..., 0, :]


# ---------------------------------------------------------------- data
df = pd.read_csv(ROOT / "data/raw/atlas/birth-wheel.csv")
df["weekday"] = pd.to_datetime(df[["year", "month", "day"]]).dt.day_of_week
# Weekends have about a third fewer births, and the count drifts from year to year.
# Dividing by the mean of the same weekday in the same year removes both.
norm = df.groupby(["year", "weekday"])["births"].transform("mean")
df["ratio"] = df["births"] / norm
ratio = df.groupby(["month", "day"])["ratio"].mean()
assert len(ratio) == 366

# A holiday that moves is spread over seven spokes. Find the day itself in every year.
week = (df["day"] - 1) // 7 + 1  # 1 for the first Monday of a month, and so on
MOVING = {
    "Memorial Day": (df["month"] == 5) & (df["weekday"] == 0) & (df["day"] > 24),
    "Labor Day": (df["month"] == 9) & (df["weekday"] == 0) & (week == 1),
    "Thanksgiving": (df["month"] == 11) & (df["weekday"] == 3) & (week == 4),
}
on_the_day = {name: df.loc[rows, "ratio"].mean() for name, rows in MOVING.items()}
assert all(rows.sum() == df["year"].nunique() for rows in MOVING.values())
christmas = (df["month"] == 12) & (df["day"] == 25)
christmas_weekday = df.loc[christmas & (df["weekday"] < 5), "ratio"].mean()

# ---------------------------------------------------------------- geometry, in inches
R0, R100 = 1.45, 3.95  # radius of 0% and of 100% of a normal day


def radius(share):
    return R0 + (R100 - R0) * np.asarray(share)


def angle(month, day):
    """Clockwise from 1 January at the top, to the middle of the day's wedge."""
    return np.pi / 2 - 2 * np.pi * (ratio.index.get_loc((month, day)) + 0.5) / 366


def xy(a, r):
    return np.stack([r * np.cos(a), r * np.sin(a)], axis=-1)


def bend(ax, text, a, r, size, font, color):
    """Write `text` along the circle of radius r, centred on angle a, upright."""
    path = TextPath((0, 0), text, size=size / 72, prop=font)
    v = path.vertices.copy()
    v[:, 0] -= (v[:, 0].min() + v[:, 0].max()) / 2
    v[:, 1] -= 0.33 * size / 72  # centre on the capitals, not on the descenders
    sign = 1 if np.sin(a) > -0.05 else -1
    bent = xy(a - sign * v[:, 0] / r, r + sign * v[:, 1])
    ax.add_patch(PathPatch(MplPath(bent, path.codes), fc=color, lw=0, zorder=6))


fig = plt.figure(figsize=(11.9, 12.9), facecolor="white")
ax = fig.add_axes([0, 0, 1, 1])
ax.set(xlim=(-5.95, 5.95), ylim=(-5.95, 6.95), aspect="equal")
ax.axis("off")

# ---------------------------------------------------------------- spokes
mid = np.array([angle(*k) for k in ratio.index])
half = np.pi / 366 * 0.80  # the 20% gap keeps the days countable
wedges = np.stack(
    [
        xy(mid - half, R0),
        xy(mid - half, radius(ratio)),
        xy(mid + half, radius(ratio)),
        xy(mid + half, R0),
    ],
    axis=1,
)
ax.add_collection(PolyCollection(wedges, fc=tint(ratio), lw=0, zorder=2))

circle = np.linspace(0, 2 * np.pi, 721)
ax.plot(*xy(circle, radius(1.0)).T, color=INK, lw=0.9, zorder=4)
ax.plot(*xy(circle, radius(0.5)).T, color="white", lw=0.9, zorder=4)

# ---------------------------------------------------------------- months and seasons
semi = fm.FontProperties(family="Source Sans 3", weight=600)
serif = fm.FontProperties(family="Source Serif 4 Display", weight=400)
for m, name in enumerate(pd.date_range("2024-01-01", periods=12, freq="MS"), start=1):
    bend(ax, f"{name:%b}".upper(), angle(m, 15), R0 - 0.15, 9.5, semi, INK)
    edge = angle(m, 1) + np.pi / 366
    ax.plot(*xy(np.array([edge, edge]), np.array([R0 - 0.27, R0 - 0.03])).T,
            color=FAINT, lw=0.8)  # fmt: skip
for name, key in {
    "Winter": (2, 1), "Spring": (5, 6), "Summer": (8, 6), "Autumn": (10, 6),
}.items():  # fmt: skip
    bend(ax, name, angle(*key), 4.72, 30, serif, "#A9B6BE")

bend(ax, "100% = a normal day", angle(2, 2), radius(1.0) + 0.11, 8, semi, INK)
bend(ax, "50%", angle(2, 2), radius(0.5) + 0.09, 8, semi, INK)


# ---------------------------------------------------------------- the notches, named
def days(month, first, last=None):
    return [(month, d) for d in range(first, (last or first) + 1)]


NOTES = [  # days, label, text position, alignment
    (days(12, 25), "Christmas Day", (-0.95, 4.62), "right"),
    (days(1, 1), "New Year’s Day", (0.62, 4.62), "left"),
    (days(5, 25, 31), "Memorial Day", (2.75, -4.3), "left"),
    (days(7, 4), "Independence Day", (-0.55, -4.75), "right"),
    (days(9, 1, 7), "Labor Day", (-3.95, -2.55), "right"),
    (days(9, 9, 20), "Mid-September", (-4.5, -0.95), "right"),
    (days(10, 31), "Halloween", (-3.98, 2.4), "right"),
    (days(11, 22, 28), "Thanksgiving", (-2.85, 3.8), "right"),
]
for span, name, pos, ha in NOTES:
    share = on_the_day.get(name, ratio[span].mean())
    a = np.mean([angle(*d) for d in span])
    if len(span) > 1:  # a bar across the days it covers, at its true height
        arc = np.linspace(angle(*span[0]) + half, angle(*span[-1]) - half, 30)
        level = share if name in on_the_day else ratio[span].max() + 0.02
        ax.plot(*xy(arc, radius(level)).T, color="white", lw=5, zorder=5,
                solid_capstyle="butt")  # fmt: skip
        ax.plot(*xy(arc, radius(level)).T, color=INK, lw=2.2, zorder=5,
                solid_capstyle="butt")  # fmt: skip
        top = radius(level)
    else:
        top = radius(share) + 0.04
    line = [xy(a, top), xy(a, 4.3), pos]
    ax.plot(*np.array(line).T, color=INK, lw=0.8, zorder=5)
    dx = 0.07 if ha == "left" else -0.07
    change = f"{100 * (share - 1):+.0f}%".replace("-", "\N{MINUS SIGN}")
    ax.text(pos[0] + dx, pos[1], name, ha=ha, va="bottom", size=11.5, color=INK)
    ax.text(pos[0] + dx, pos[1], change, ha=ha, va="top", size=17,
            weight="bold", color=BLUE if share < 1 else PINK)  # fmt: skip

# ---------------------------------------------------------------- words
ax.text(0, 0.30, f"{df['births'].sum() / 1e6:.1f}", ha="center", va="center", size=34,
        family="Source Serif 4 Display", weight=600, color=INK)  # fmt: skip
ax.text(0, -0.28, "million births\n1994 to 2014", ha="center", va="center", size=11,
        color=QUIET)  # fmt: skip

ax.text(-5.45, 6.35, "Fewer babies arrive on the big holidays", va="center",
        size=36, family="Source Serif 4 Display", weight=600, color=INK)  # fmt: skip
ax.text(-5.45, 5.98,
        "US births by day of the year. A spoke is one calendar date; its length is "
        "births as a share of the average\nfor that weekday in that year. In "
        "California, caesareans account for about half of the holiday dip, and "
        "the\nmissing births "
        "move to the days and weeks around it.",
        va="top", size=12, color=QUIET)  # fmt: skip
ax.text(-5.45, -5.72,
        "Memorial Day, Labor Day and Thanksgiving move within a week, so their spokes "
        "blur the dip: the dark bar shows births on the holiday itself.\nFixed dates "
        "include weekends; when Christmas falls on a weekday, births are "
        f"{100 * (1 - christmas_weekday):.0f}% below normal. 29 February averages 5 "
        "leap years, other dates 21 years.\n"
        "Data: National Center for Health Statistics (1994 to 2003), Social Security "
        "Administration (2004 to 2014), via FiveThirtyEight. Cause: NBER paper 27326.",
        va="bottom", size=8.5, color=QUIET)  # fmt: skip

for ext in ("png", "pdf"):
    out = ROOT / "figures" / f"birth-wheel.{ext}"
    out.parent.mkdir(exist_ok=True)
    fig.savefig(out, dpi=150)
