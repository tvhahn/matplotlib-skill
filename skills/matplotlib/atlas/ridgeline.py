# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Ridgeline with a value gradient: two humps of life expectancy became nearly one

Use when: one variable, 6 to 20 groups with a natural order (years, dose, depth),
    and the news is how the shape of the distribution moves or changes.
Avoid when: groups have no order, or readers must read off heights. Overlap hides
    the feet of the ridges, so use small multiples if the tails are the story.
Technique: a weighted kernel density in four lines of numpy; one imshow gradient
    clipped to each ridge, so colour means the value and not the group (it repeats
    the x axis on purpose, to carry the axis into the overlaps); three named
    members threaded through the ridges so that the shape has a cause.
Adapt: BANDWIDTH first (in data units; print it on the figure), then OVERLAP.
    Drop the weights if each row of your data counts the same.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.patheffects import withStroke

ROOT = Path(__file__).resolve().parents[3]
for ttf in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(ttf)
plt.rcParams.update(
    {"font.family": ["Source Sans 3", "DejaVu Sans"], "pdf.fonttype": 42}
)

GROUND, INK, QUIET = "#eef1ef", "#1d2b2e", "#5d6b6d"
LO, HI = 24, 91  # years of life on the x axis
BANDWIDTH = 3.5  # years; the same for every ridge, so that shapes compare
OVERLAP = 2.7  # height of the tallest ridge, in row spacings

# Low values are dark and warm, high values dark and cool, the old gap between
# the two humps is pale. The poles stay apart in deuteranopia (red-brown, teal).
cmap = LinearSegmentedColormap.from_list(
    "life",
    [
        (0.00, "#5e1a1e"),
        (0.24, "#a8402c"),
        (0.40, "#dd8a4b"),
        (0.53, "#efd9a0"),
        (0.65, "#8fc0ae"),
        (0.78, "#2f8289"),
        (1.00, "#103f52"),
    ],
)

# The file holds other years and some late-reporting countries. Keep the
# five-yearly estimates and only the countries present in all twelve of them,
# so that no ridge changes shape because a country joined.
df = pd.read_csv(ROOT / "data/raw/public/gapminder.csv")
years = list(range(1952, 2008, 5))
df = df[df["year"].isin(years)]
df = df[df.groupby("country")["year"].transform("nunique") == len(years)]

x = np.linspace(LO - 6, HI + 6, 900)


def density(values, weights):
    """Gaussian kernel density; each country counts by its population."""
    k = np.exp(-0.5 * ((x[:, None] - values) / BANDWIDTH) ** 2)
    return k @ weights / weights.sum() / (BANDWIDTH * np.sqrt(2 * np.pi))


ridges = {}
for year, g in df.groupby("year"):
    ridges[year] = density(g["lifeExp"].to_numpy(), g["pop"].to_numpy())
unit = OVERLAP / max(r.max() for r in ridges.values())
life = df.pivot(index="country", columns="year", values="lifeExp")
world = df.groupby("year")[["lifeExp", "pop"]].apply(
    lambda g: np.average(g["lifeExp"], weights=g["pop"])
)
gap = life.loc["United States"] - life.loc["India"]
print(df["country"].nunique(), "countries; world mean", *world.round(1))
print("US minus India:", *gap.round(1))
for yr, r in ridges.items():
    top = (r[1:-1] > r[:-2]) & (r[1:-1] > r[2:]) & (r[1:-1] > 0.1 * r.max())
    print(yr, "peaks at", x[1:-1][top].round(1))

fig = plt.figure(figsize=(8, 10.4), facecolor=GROUND)
ax = fig.add_axes([0.10, 0.092, 0.84, 0.758], facecolor="none")
row = {year: len(years) - 1 - i for i, year in enumerate(years)}

for year in years:
    y0, h = row[year], ridges[year] * unit
    z = 10 * (len(years) - y0)
    edge = ax.fill_between(x, y0, y0 + h, fc="none", ec="none")
    grad = ax.imshow(
        np.linspace(0, 1, 512)[None], extent=(LO, HI, y0, y0 + OVERLAP), aspect="auto",
        cmap=cmap, zorder=z, interpolation="bilinear",
    )  # fmt: skip
    grad.set_clip_path(edge.get_paths()[0], ax.transData)
    ax.plot(x, y0 + h, color=GROUND, lw=2.6, zorder=z + 1)
    ax.plot(x, y0 + h, color=INK, lw=0.8, zorder=z + 2)
    ax.plot([LO, HI], [y0, y0], color=INK, lw=0.5, alpha=0.35, zorder=z + 2)
    ax.text(
        LO - 1.2, y0, str(year), ha="right", va="center", fontsize=11, color=INK,
        weight="bold" if year in (years[0], years[-1]) else "normal",
    )  # fmt: skip


# Three countries threaded through the baselines. In 2007 they stand under the one
# hump; in 1952 they were on opposite sides of a gap.
def on_ridge(at, level, words, color="white", **kw):
    """Text whose halo is the ridge's own colour, so curves stop short of it."""
    halo = withStroke(linewidth=3, foreground=cmap((at - LO) / (HI - LO)))
    ax.text(
        at, level, words, fontsize=11, color=color, weight="bold", path_effects=[halo],
        zorder=600, **{"ha": "center", **kw},
    )  # fmt: skip


short = {"United States": "US"}
for name in ("India", "China", "United States"):
    pos = life.loc[name]
    levels = [row[y] for y in years]
    ax.plot(pos, levels, color="white", lw=1.0, zorder=500)
    ax.scatter(pos, levels, s=22, color="white", ec=INK, lw=0.9, zorder=601)
    on_ridge(pos[1952], row[1952] + 0.14, f"{short.get(name, name)} {pos[1952]:.0f}",
             INK if pos[1952] > 60 else "white")  # fmt: skip
    ax.text(
        pos[2007], -0.17, f"{short.get(name, name)} {pos[2007]:.0f}", fontsize=11,
        color=INK, weight="bold", ha="center", va="top",
    )  # fmt: skip
on_ridge(40.9, row[1962] + 0.12, "Famine", ha="right")
ax.annotate(
    "", (life.loc["China", 1962], row[1962] + 0.05), (41.2, row[1962] + 0.19),
    arrowprops=dict(arrowstyle="-", color="white", lw=0.9, shrinkA=0, shrinkB=2,
                    connectionstyle="arc3,rad=-0.3"), zorder=600,
)  # fmt: skip

# --- name the humps
under50 = df[(df["year"] == 2007) & (df["lifeExp"] < 50)]
share = under50["pop"].sum() / df.loc[df["year"] == 2007, "pop"].sum()
print(
    f"below 50 in 2007: {share:.1%}",
    under50.groupby("continent")["pop"].sum().to_string(),
)
top = row[1952] + ridges[1952].max() * unit
ax.text(
    42,
    top + 0.16,
    "Most of Asia and Africa",
    fontsize=13,
    color="#8a3324",
    ha="center",
    weight="bold",
)
rich = row[1952] + ridges[1952][x > 60].max() * unit
ax.text(
    67,
    rich + 0.16,
    "Europe and North America",
    fontsize=13,
    color="#22666d",
    ha="center",
    weight="bold",
)
ax.text(
    47.5,
    0.47,
    f"{share:.0%} still below 50, nearly all in Africa",
    fontsize=10.5,
    color="#8a3324",
    ha="center",
    zorder=600,
)

ax.set(xlim=(LO, HI), ylim=(-0.12, len(years) - 1 + OVERLAP * 0.92))
ax.set_xticks(range(30, 81, 10), ["30", "40", "50", "60", "70", "80 years"])
ax.set_yticks([])
ax.tick_params(length=0, labelsize=11, colors=QUIET, pad=22)
ax.spines[:].set_visible(False)

# --- words
LEFT = 0.045
fig.text(
    LEFT, 0.938, "Two worlds in 1952. Nearly one by 2007.", fontsize=29, color=INK,
    family=["Source Serif 4 Display", "DejaVu Serif"], weight="semibold",
)  # fmt: skip
fig.text(
    LEFT,
    0.923,
    "How long a newborn could expect to live, with every country counted by its "
    f"population.\nIndia trailed the United States by {gap[1952]:.0f} years in "
    "1952 and "
    f"by {gap[2007]:.0f} in 2007.",
    fontsize=12.5,
    color=QUIET,
    va="top",
    linespacing=1.1,
)
fig.text(
    LEFT,
    0.020,
    f"Data: Gapminder, {life.shape[0]} countries with estimates in all twelve "
    "years. National "
    f"averages, smoothed with a {BANDWIDTH}-year Gaussian kernel.",
    fontsize=8,
    color=QUIET,
)

(ROOT / "figures").mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(ROOT / f"figures/ridgeline.{ext}", dpi=150, facecolor=GROUND)
