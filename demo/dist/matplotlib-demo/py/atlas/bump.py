# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Bump chart: five of the six European countries in the 1950 top 15 have left it.

Use when: the order matters more than the amounts, and it changes: rankings over
    many periods with 8 to 20 items and a few that carry the story.
Avoid when: gaps between items matter (a rank hides that China is ten times Japan),
    or when nothing crosses; then use lines of the values.
Technique: ranks eased with a small Gaussian so that a swap reads as a crossing; a
    ground-coloured casing under every ribbon, so the top one passes over; a gradient
    laid on the bottom edge so that items fade as they leave the list.
Adapt: `TOP` and the groups in `EUROPE` and `AFRICA`, then the easing width.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.colors import LinearSegmentedColormap

ROOT = Path(__file__).resolve().parents[3]
TOP = 15
HOLD = 3  # years of level ribbon beyond each end
EUROPE = {"Russia", "Germany", "United Kingdom", "Italy", "France", "Ukraine"}
AFRICA = {"Nigeria", "Ethiopia", "Egypt", "Democratic Republic of Congo"}
SHORT = {"Democratic Republic of Congo": "DR Congo"}
COUNT = ["none", "one", "two", "three", "four", "five", "six"]
GROUND, INK, QUIET = "#ffffff", "#1d2327", "#666f76"
BLUE, AMBER, GREY = "#1f4e9c", "#d9820f", "#d3d8dc"


def ease(rank, per_year=12, width=0.75):
    """Yearly ranks on a fine grid, blurred over a few months on each side.

    The first and last ranks are held for `HOLD` more years, so that a swap close
    to either end still leaves the ribbon level where its name is.
    """
    n = per_year * (len(rank) - 1 + 2 * HOLD) + 1
    years = np.linspace(rank.index[0] - HOLD, rank.index[-1] + HOLD, n)
    # Hold each rank for its whole year, so the blur is centred on the swap.
    whole = np.round(years).clip(rank.index[0], rank.index[-1])
    k = np.arange(-4 * per_year, 4 * per_year + 1) / per_year
    g = np.exp(-0.5 * (k / width) ** 2)
    y = np.pad(rank.loc[whole].to_numpy(), len(k) // 2, mode="edge")
    return years, np.convolve(y, g / g.sum(), "valid")


def colour_of(country):
    return BLUE if country in EUROPE else AMBER if country in AFRICA else GREY


def main():
    """Draw the ranking. Saves figures/bump.png and .pdf."""
    # --- Style Setup ---
    for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
        font_manager.fontManager.addfont(f)
    plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]

    # --- Data ---
    df = pd.read_csv(ROOT / "data/raw/atlas/bump.csv")
    pop = df.pivot(index="year", columns="entity", values="population")
    rank = pop.rank(axis=1, ascending=False)
    first, last = rank.index[0], rank.index[-1]
    listed = rank.columns[(rank <= TOP).any()]
    in_first = {c for c in EUROPE if rank.loc[first, c] <= TOP}
    in_last = {c for c in EUROPE if rank.loc[last, c] <= TOP}
    assert (len(in_first), in_last) == (6, {"Russia"}), "the subtitle is no longer true"

    # --- Plot ---
    fig = plt.figure(figsize=(9.2, 9.6), dpi=150, facecolor=GROUND)
    ax = fig.add_axes([0.195, 0.105, 0.655, 0.74])
    ax.set_axis_off()

    # Grey first, then the two groups, so the story passes over the context.
    order = sorted(listed, key=lambda c: (colour_of(c) != GREY, c in AFRICA, c))
    for z, c in enumerate(order):
        x, y = ease(rank[c])
        lw = 6 if colour_of(c) == GREY else 11
        ax.plot(x, y, color=GROUND, lw=lw + 4, zorder=z + 2, solid_capstyle="butt")
        ax.plot(x, y, color=colour_of(c), lw=lw, zorder=z + 2.5, solid_capstyle="butt")

    # Countries leave through the bottom edge instead of being cut by it.
    fade = LinearSegmentedColormap.from_list("fade", [GROUND + "00", GROUND])
    ax.imshow(
        np.linspace(0, 1, 64)[:, None],
        extent=(first - HOLD, last + HOLD, TOP + 1.2, TOP + 0.45),
        cmap=fade,
        aspect="auto",
        zorder=90,
    )
    ax.set_xlim(first - HOLD, last + HOLD)
    ax.set_ylim(TOP + 1.2, 0.5)

    # --- Names at both ends, with the rank inside the margin ---
    for yr, ha, side in ((first, "right", -1), (last, "left", 1)):
        for c in rank.columns[rank.loc[yr] <= TOP]:
            r = int(rank.loc[yr, c])
            strong = colour_of(c) != GREY
            kw = dict(
                textcoords="offset points",
                va="center",
                annotation_clip=False,
                color=colour_of(c) if strong else QUIET,
                fontweight="semibold" if strong else "normal",
            )
            end = yr + side * HOLD
            ax.annotate(r, (end, r), (13 * side, 0), ha="center", fontsize=11, **kw)
            name = SHORT.get(c, c)
            ax.annotate(name, (end, r), (25 * side, 0), ha=ha, fontsize=12.5, **kw)
        ax.annotate(
            yr, (yr + side * HOLD, 0.5), (25 * side, 6), textcoords="offset points",
            ha=ha,
            fontsize=13, color=INK, fontweight="bold", annotation_clip=False,
        )  # fmt: skip

    # Time runs along the top, on the line of the two years that frame the chart.
    for yr in range(1960, last, 10):
        ax.plot([yr, yr], [0.55, 0.68], color=QUIET, lw=0.6)
        ax.annotate(
            yr, (yr, 0.5), (0, 6), textcoords="offset points", ha="center",
            fontsize=11, color=QUIET, annotation_clip=False,
        )  # fmt: skip

    # --- The year each European country leaves for good ---
    # Three leave within a decade, so their labels lean away from each other.
    lean = {
        "France": ("right", 1.3),
        "Italy": ("center", -1.2),
        "United Kingdom": ("left", -0.2),
    }
    for c in sorted(in_first - in_last):
        gone = rank.index[rank[c] <= TOP].max() + 1
        ha, shift = lean.get(c, ("center", 0))
        name = c.replace("United Kingdom", "UK")
        ax.text(
            gone + shift, TOP + 1.25, f"{name}\n{gone}", ha=ha, va="top",
            fontsize=11.5, color=BLUE, fontweight="semibold",
        )  # fmt: skip
        # Its name again on a late level stretch, before the ribbons run together.
        r = rank.loc[first:gone, c]
        run = (r != r.shift()).cumsum()
        level = [s.index for _, s in r.groupby(run) if len(s) >= 4 and s.iloc[0] <= TOP]
        years = max(level[-3:], key=len)
        ax.text(
            years.to_numpy().mean(), r[years[0]] + 0.015, name, ha="center",
            va="center_baseline", fontsize=9, color=GROUND, fontweight="bold",
            zorder=80,
        )  # fmt: skip
    ax.text(
        first - HOLD, TOP + 1.25, f"Left the\ntop {TOP} in", va="top", fontsize=11.5,
        color=QUIET,
    )  # fmt: skip

    # --- Title ---
    fig.text(
        0.045, 0.94, f"Five of Europe’s six have left the top {TOP}",
        fontsize=33, fontweight="bold", color=INK,
    )  # fmt: skip
    # One line in three colours: each piece starts where the last one ended.
    n_africa = sum(rank.loc[last, c] <= TOP for c in AFRICA)
    x = 0.045
    then, now = COUNT[len(in_first)], COUNT[len(in_last)]
    for words, colour in (
        (
            f"The {TOP} most populous countries. In {first} {then} were ",
            QUIET,
        ),
        ("European", BLUE),
        (f". In {last} {now} is, and {COUNT[n_africa]} are ", QUIET),
        ("African", AMBER),
        (".", QUIET),
    ):
        weight = "normal" if colour == QUIET else "bold"
        t = fig.text(x, 0.902, words, fontsize=14, color=colour, fontweight=weight)
        # Text is hinted per dpi, so this only lines up if fig.dpi is the saved dpi.
        x += t.get_window_extent().width / fig.bbox.width
    fig.text(
        0.045, 0.012,
        "Russia is counted as European; borders are those of today. Swaps between "
        "ranks are eased, and the first and last ranks are drawn on a little.\n"
        "Mexico, Vietnam and the Philippines join in grey from below. "
        "Source: UN World Population Prospects 2024, via Our World in Data.",
        fontsize=9.5, color=QUIET,
    )  # fmt: skip

    # --- Save ---
    (ROOT / "figures").mkdir(exist_ok=True)
    for ext in ("png", "pdf"):
        fig.savefig(ROOT / f"figures/bump.{ext}", dpi=150)


if __name__ == "__main__":
    main()
