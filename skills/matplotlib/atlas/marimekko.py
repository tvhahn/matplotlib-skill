# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Marimekko: the average American emits as much CO2 as 14 people in Africa.

Use when: a total is the product of two things worth seeing (people x rate,
    price x volume), and a few groups make up the whole.
Avoid when: there are more than about 15 groups, or widths are nearly equal
    (then it is only a stacked bar with harder labels).
Technique: bar edges from a cumulative sum, so width is data; a stack inside
    each block; a square of known area, drawn to scale, as the key.
Adapt: the three columns (width, height, parts), then the sort. Sort by height:
    it turns the blocks into a staircase and frees a corner for the title.
    LIFT holds hand-set label offsets for this data: empty it and start again.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
from matplotlib import font_manager
from matplotlib.patches import Rectangle

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
SERIF = ["Source Serif 4 Display", "DejaVu Serif"]

GROUND, INK, QUIET = "#ffffff", "#1f2326", "#666e73"
FUELS = {  # bottom to top: the colours of the things themselves
    "coal": ("Coal", "#2f3337"),
    "oil": ("Oil", "#8c5a2b"),
    "gas": ("Gas", "#7fb2cf"),
    "rest": ("Cement, flaring, other", "#d3d2cc"),
}

df = pd.read_csv(ROOT / "data/raw/atlas/marimekko.csv")
df["rest"] = df["co2"] - df[["coal_co2", "oil_co2", "gas_co2"]].fillna(0).sum(axis=1)
df = df.rename(columns={"coal_co2": "coal", "oil_co2": "oil", "gas_co2": "gas"})
blocks = df.groupby("region")[["population", "co2", *FUELS]].sum()
blocks["people"] = blocks["population"] / 1e9
blocks["each"] = blocks["co2"] * 1e6 / blocks["population"]  # tonnes per person
blocks = blocks.sort_values("each", ascending=False)
blocks["x"] = blocks["people"].cumsum() - blocks["people"]
world = blocks["co2"].sum() * 1e6 / blocks["population"].sum()

fig = plt.figure(figsize=(14, 9), facecolor=GROUND)
ax = fig.add_axes([0.068, 0.165, 0.905, 0.795])
ax.set(xlim=(0, blocks["people"].sum()), ylim=(0, 16))
ax.axis("off")

for b in blocks.itertuples():
    y = 0
    for fuel, (_, colour) in FUELS.items():
        h = getattr(b, fuel) / b.co2 * b.each
        ax.add_patch(Rectangle((b.x, y), b.people, h, fc=colour, ec="none"))
        y += h
    ax.add_patch(Rectangle((b.x, 0), b.people, b.each, fc="none", ec=GROUND, lw=1.2))

# The world average, drawn only over the regions that fall short of it.
ax.plot([4.42, 8.2], [world, world], color=QUIET, lw=1, ls=(0, (4, 3)), zorder=0)
ax.text(
    8.15,
    world + 0.12,
    f"World average: {world:.1f} tonnes per person",
    ha="right",
    fontsize=12,
    color=QUIET,
)

# Labels hang to the right of each block's top left corner: the staircase
# leaves that space free. Crowded ones are lifted onto a leader line.
LIFT = {
    "Oceania": 1.95,
    "Japan, S. Korea, Taiwan": 1.1,
    "Rest of North America": 1.1,
    "South America": 0.85,
}
STARS = {"United States", "Africa"}
for b in blocks.itertuples():
    y = b.each + 0.16
    if b.Index == "China":  # wide enough to be labelled inside
        continue
    if b.Index in LIFT:
        x = b.x + b.people / 2
        y += LIFT[b.Index]
        ax.plot([x, x], [b.each, y + 0.42], color=QUIET, lw=0.7)
        x += 0.03
    else:
        x = b.x + 0.012
    star = b.Index in STARS
    num = ax.text(
        x, y, f"{b.each:.1f}", fontsize=24 if star else 14, weight="bold", color=INK
    )
    # Placed from the number's right edge, so the pair shares one baseline.
    ax.annotate(
        b.Index.replace("European Union", "EU"),
        (1, y),
        (5, 0),
        xycoords=(num, "data"),
        textcoords="offset points",
        color=INK,
        fontsize=15 if star else 12.5,
        weight="semibold" if star else "normal",
    )

# The largest block explains the colours, so there is no legend.
c = blocks.loc["China"]
y = 0
for fuel, (word, _) in FUELS.items():
    h = c[fuel] / c["co2"] * c["each"]
    ink = "white" if fuel in ("coal", "oil") else INK
    ax.text(
        c["x"] + 0.06,
        y + h - 0.13 if fuel == "coal" else y + h / 2,
        word,
        va="top" if fuel == "coal" else "center",
        fontsize=13,
        color=ink,
    )
    y += h
num = ax.text(
    c["x"] + 0.055, 0.35, f"{c['each']:.1f}", fontsize=24, weight="bold", color="white"
)
ax.annotate(
    "China",
    (1, 0.35),
    (6, 0),
    xycoords=(num, "data"),
    weight="semibold",
    textcoords="offset points",
    fontsize=15,
    color="white",
)

# Under the floor: a row of totals, then the scale that the widths are drawn to.
for b in blocks.itertuples():
    if b.Index != "Oceania":  # too thin to carry a number; given in the source line
        ax.text(
            b.x + b.people / 2,
            -0.2,
            f"{b.co2 / 1000:.1f}",
            ha="center",
            va="top",
            fontsize=13,
            weight="bold",
            color=INK,
        )
side = dict(ha="right", va="top", fontsize=11, color=QUIET, linespacing=0.95)
ax.text(-0.05, -0.2, "Total,\nbillion t", **side)
ax.text(-0.05, -1.45, "People", **side)
ax.plot([0, 8], [-1.25, -1.25], color=QUIET, lw=0.8, clip_on=False)
for n in range(0, 9, 2):
    ax.plot([n, n], [-1.25, -1.38], color=QUIET, lw=0.8, clip_on=False)
    ax.text(
        n,
        -1.45,
        f"{n} billion" if n else "0",
        ha="center",
        va="top",
        fontsize=11,
        color=QUIET,
    )
top = blocks["each"].max()
ax.text(0, top + 1.1, "Tonnes of CO₂ per person", fontsize=12, color=QUIET)

# Key: a block of known area at the same scale as the chart.
kx, ky, kw, kh = 4.55, 7.1, 0.5, 2.0  # half a billion people x 2 t = 1 billion t
ax.add_patch(Rectangle((kx, ky), kw, kh, fc="#ebecea", ec=QUIET, lw=1))
ax.text(
    kx + kw / 2,
    ky + kh / 2,
    "1 billion\ntonnes",
    ha="center",
    va="center",
    fontsize=12,
    color=INK,
    linespacing=0.95,
)
ax.text(
    kx + kw / 2,
    ky - 0.12,
    "500 million people",
    ha="center",
    va="top",
    fontsize=11,
    color=QUIET,
)
ax.text(
    kx + kw + 0.04,
    ky + kh / 2,
    "2 tonnes\neach",
    va="center",
    fontsize=11,
    color=QUIET,
    linespacing=0.95,
)

us, africa = blocks.loc["United States"], blocks.loc["Africa"]
ax.text(
    africa["x"],
    ky + kh,
    f"Africa has {africa['people'] / us['people']:.1f} times as "
    "many\npeople as the United States\n"
    f"and {africa['co2'] / us['co2']:.0%} of its emissions.",
    fontsize=14,
    color=INK,
    va="top",
    linespacing=1.05,
)

# The headline starts right of the tallest block, in the space the staircase leaves,
# not on the left edge that the source line keeps.
ratio = us["each"] / africa["each"]
fig.text(
    0.252,
    0.955,
    f"The average American emits\nas much CO₂ as {ratio:.0f} people in Africa",
    family=SERIF,
    weight="semibold",
    fontsize=38,
    color=INK,
    va="top",
    linespacing=0.9,
)
fig.text(
    0.254,
    0.785,
    "Width is population and height is CO₂ per person, so the area "
    "of a block is that region’s total.",
    fontsize=14,
    color=QUIET,
    va="top",
)
fig.text(
    0.068,
    0.022,
    "Source: Our World in Data (Global Carbon Budget), CC BY 4.0. "
    "Fossil fuels and industry in 2024, counted where they are burned; no land use or "
    "international transport. "
    f"Oceania’s total is {blocks.loc['Oceania', 'co2'] / 1000:.1f} billion t.",
    fontsize=9,
    color=QUIET,
)

out = ROOT / "figures"
out.mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(out / f"marimekko.{ext}", dpi=150, facecolor=GROUND)
