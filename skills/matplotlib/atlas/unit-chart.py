# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Unit chart: on the Titanic most boys under 10 lived; of males 15 to 24, 1 in 10.

Use when: the rows are people (or other things worth meeting one at a time),
    there are roughly 50 to 1,500 of them, and the split is the story.
Avoid when: counts are in the thousands, or exact rates matter more than the
    people behind them (use bars or dots with intervals).
Technique: hand-made Path figures as scatter markers; one row and column index
    per person, computed with cumcount; a waterline that splits the outcome, so
    position tells the story and colour only has to carry sex.
Adapt: the band edges, PER_ROW, and what sits next to the line (put the group
    in your claim there, where both sides can be compared).
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.colors import LinearSegmentedColormap, to_rgb
from matplotlib.path import Path as Shape

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
SERIF = ["Source Serif 4 Display", "DejaVu Serif"]

AIR, WATER, DEPTH = "#f4f7f8", "#cfdfe5", "#a9c3ce"
INK, QUIET = "#14232e", "#4d6370"
COLOUR = {"male": "#17405f", "female": "#d1452f"}
PER_ROW, BAND_GAP, ROW = 5, 1.3, 1.72  # figures per row, gap, row height


def person(*parts):
    """A head and some polygons, joined into one marker 1 unit tall."""
    head = Shape.circle((0, 0.36), 0.135)
    polys = [Shape(np.array(p + p[:1]), closed=True) for p in parts]
    return Shape.make_compound_path(head, *polys)


# Outlines run clockwise from the left shoulder. The second one has a skirt.
# fmt: off
MAN = person([(-0.21, 0.19), (0.21, 0.19), (0.21, -0.12), (0.13, -0.12), (0.13, -0.5),
              (0.02, -0.5), (0.02, -0.12), (-0.02, -0.12), (-0.02, -0.5), (-0.13, -0.5),
              (-0.13, -0.12), (-0.21, -0.12)])
WOMAN = person([(-0.12, 0.19), (0.12, 0.19), (0.27, -0.25), (0.11, -0.25), (0.11, -0.5),
                (0.02, -0.5), (0.02, -0.25), (-0.02, -0.25), (-0.02, -0.5),
                (-0.11, -0.5), (-0.11, -0.25), (-0.27, -0.25)])
# fmt: on

df = pd.read_csv(ROOT / "data/raw/public/titanic.csv")
df["band"] = (df["age"] // 5).clip(upper=13)  # 13 is 65 and over
UNKNOWN = 14
df["band"] = df["band"].fillna(UNKNOWN).astype(int)
df["child"] = df["age"] < 10

# Give every passenger a seat: men and boys nearest the waterline, oldest last.
df = df.sort_values(["sex", "age"], ascending=[False, True], kind="stable")
seat = df.groupby(["band", "survived"]).cumcount()
wide = np.where(df["band"] == UNKNOWN, 2 * PER_ROW, PER_ROW)
row, col = seat // wide, seat % wide
left = df["band"] * (PER_ROW + BAND_GAP) + np.where(df["band"] == UNKNOWN, 2.2, 0)
df["x"] = left + col
# Survivors stand on the waterline. The age labels sit just under it.
df["y"] = np.where(df["survived"] == 1, 1.25 + row * ROW, -4.1 - row * ROW)

fig = plt.figure(figsize=(12, 8.65), facecolor=AIR)
ax = fig.add_axes([0, 0, 1, 1])
unit = 7.9  # points per figure width; fixes both axis ranges, so nothing stretches
w, h = (d * 72 / unit for d in fig.get_size_inches())
x0, y0 = -4.4, -44.2
sea = LinearSegmentedColormap.from_list("sea", [DEPTH, WATER])
ax.imshow(
    np.linspace(0, 1, 256)[:, None],
    extent=(x0, x0 + w, y0, 0),
    cmap=sea,
    origin="lower",
    aspect="auto",
)
ax.set(xlim=(x0, x0 + w), ylim=(y0, y0 + h))
ax.axis("off")

for (sex, lived, child), g in df.groupby(["sex", "survived", "child"]):
    size = 9.2 if child else 12.4  # points tall
    rgb = np.array(to_rgb(COLOUR[sex]))
    if not lived:  # seen through the water
        rgb = 0.62 * rgb + 0.38 * np.array(to_rgb(WATER))
    drop = (12.4 - size) / 2 / unit  # children stand on the same floor
    ax.scatter(
        g["x"],
        g["y"] - drop,
        s=size**2,
        color=[rgb],
        lw=0,
        marker=MAN if sex == "male" else WOMAN,
    )

for b in range(UNKNOWN):
    name = "65 up" if b == 13 else f"{5 * b}–{5 * b + 4}"
    ax.text(
        b * (PER_ROW + BAND_GAP) + (PER_ROW - 1) / 2,
        -1.45,
        name,
        ha="center",
        va="center",
        fontsize=10,
        color=INK,
    )
ax.text(
    left.max() + PER_ROW - 0.5,
    -1.45,
    "Age not known",
    ha="center",
    va="center",
    fontsize=10,
    color=INK,
)
ax.text(
    x0 + 1.9,
    -1.45,
    "Age",
    ha="center",
    va="center",
    fontsize=10,
    color=INK,
    weight="bold",
)

# Every number below is counted from the same rows that were drawn. A bracket
# under the two bands of each group ties the title to the figures it is about.
male = df[df["sex"] == "male"]
boys, youths = male[male["age"] < 10], male[male["age"].between(15, 24.99)]
for g, who in [(boys, "of boys under 10 lived"), (youths, "of males 15 to 24 lived")]:
    bands = df[df["band"].isin(g["band"])]
    a, b, y = bands["x"].min() - 0.5, bands["x"].max() + 0.5, bands["y"].min() - 1.6
    ax.plot([a, a, b, b], [y + 0.6, y, y, y + 0.6], color=INK, lw=1.3)
    rate, count = g["survived"].mean(), f"{g['survived'].sum()} of {len(g)}"
    ax.text(
        a,
        y - 0.3,
        f"{rate:.0%}",
        fontsize=34,
        weight="bold",
        va="top",
        color=COLOUR["male"],
    )
    ax.text(a, y - 5.6, f"{who}\n{count}", fontsize=12, color=INK, va="top")

n = df["survived"].value_counts()
ax.text(68, 9.6, f"{n[1]} lived", fontsize=28, weight="bold", color=INK, va="bottom")
ax.text(68, 9.2, "standing above the waterline", fontsize=12, color=QUIET, va="top")
ax.text(56, -20.8, f"{n[0]} died", fontsize=28, weight="bold", color=INK, va="bottom")
ax.text(
    56, -21.2, "shown below it, in the same age group", fontsize=12, color=INK, va="top"
)
for k, (sex, marker, word) in enumerate(
    [("female", WOMAN, "women and girls"), ("male", MAN, "men and boys")]
):
    g = df[df["sex"] == sex]
    y = -26.8 - 2.4 * k
    ax.scatter([56.5], [y], s=12.4**2, marker=marker, color=COLOUR[sex], lw=0)
    ax.text(
        57.8,
        y,
        f"{word}: {g['survived'].mean():.0%} lived",
        va="center",
        fontsize=12,
        color=INK,
    )

fig.text(
    0.035,
    0.955,
    "Most boys under 10 survived the Titanic.\n"
    "From 15 to 24, about nine in ten males died.",
    family=SERIF,
    weight="semibold",
    fontsize=31,
    color=INK,
    va="top",
    linespacing=0.9,
)
fig.text(
    0.036,
    0.8,
    f"Each figure is one person in this {len(df)}-passenger sample. "
    "Small figures are children under 10.",
    fontsize=13.5,
    color=QUIET,
    va="top",
)
fig.text(
    0.036,
    0.022,
    "Source: Titanic passenger data (seaborn-data copy), "
    f"a sample of {len(df)} of the roughly 1,300 passengers aboard. No crew.",
    fontsize=9,
    color=INK,
)

out = ROOT / "figures"
out.mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(out / f"unit-chart.{ext}", dpi=150, facecolor=AIR)
