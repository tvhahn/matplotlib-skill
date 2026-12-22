# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Connected path: the US pays the most for health and its people live the shortest.

Use when: two measures move together through time and the route is the story: where
    one path leaves the others, turns, or doubles back.
Avoid when: the reader mainly needs each measure against time (draw two line charts);
    when paths tangle (past about six, highlight one and grey the rest); or when one
    axis is money in current prices and points decades apart would be compared.
Technique: line width that grows with time, so direction needs no arrowheads; segments
    drawn only between consecutive years, so missing years stay visible as gaps; one
    year marked on every path, so that the comparison is made within that year.
Adapt: the highlighted path, the year that is compared (`MARK`) and the partner it is
    compared with; a linear axis if neither measure grows by a factor.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.collections import LineCollection

ROOT = Path(__file__).resolve().parents[3]
GROUND, INK, QUIET, RULE = "#eef4f2", "#17302c", "#56706a", "#cfdcd8"
PEER, US = "#7fa39b", "#c4182b"  # hospital green, and the red of the cross
MARK = 2019  # compare within this year: the last one before the pandemic
NAMES = {"Great Britain": "UK"}


def path(ax, d, colour, thin, thick, zorder):
    """One country's route, a segment for each pair of consecutive years."""
    d = d.sort_values("Year")
    xy = d[["Spending_USD", "Life_Expectancy"]].to_numpy()
    year = d["Year"].to_numpy()
    joined = np.diff(year) == 1
    ends = year[1:][joined]
    widths = np.interp(ends, [1970, MARK], [thin, thick])
    segments = np.stack([xy[:-1], xy[1:]], axis=1)[joined]
    solid = ends <= MARK
    # A casing in the ground colour keeps the paths apart where they cross.
    for extra, c in ((2.2, GROUND), (0, colour)):
        ax.add_collection(
            LineCollection(
                segments[solid], colors=c, linewidths=widths[solid] + extra,
                capstyle="round", zorder=zorder + (extra == 0) * 0.5,
            )
        )  # fmt: skip
    # The pandemic year is drawn, but as a tail that does not carry the comparison.
    ax.add_collection(
        LineCollection(
            segments[~solid], colors=colour, linewidths=thick * 0.55,
            linestyles=(0, (1.6, 1.1)), zorder=zorder,
        )
    )  # fmt: skip
    # A year with no neighbour has no segment, so give it a dot of its own.
    alone = ~(np.r_[False, joined] | np.r_[joined, False])
    ax.plot(*xy[alone].T, "o", ms=3, color=colour, zorder=zorder)


def main():
    """Draw six paths. Saves figures/connected-path.png and .pdf."""
    # --- Style Setup ---
    for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
        font_manager.fontManager.addfont(f)
    plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]

    # --- Data ---
    df = pd.read_csv(ROOT / "data/raw/public/healthexp.csv")
    at = df.set_index(["Country", "Year"]).sort_index()
    last = df["Year"].max()
    end, then = at.xs(last, level="Year"), at.xs(MARK, level="Year")
    for e in (then, end):  # the title has to hold with and without the pandemic
        assert e["Spending_USD"].idxmax() == e["Life_Expectancy"].idxmin() == "USA"
    us = at.loc["USA"]

    # --- Plot ---
    fig = plt.figure(figsize=(10.8, 9), facecolor=GROUND)
    ax = fig.add_axes([0.062, 0.125, 0.893, 0.69], facecolor=GROUND)
    # Equal steps are equal ratios, so four decades of rising prices take less room.
    ax.set_xscale("log")
    ax.set_xlim(112, 16500)
    ax.set_ylim(70, 86.2)
    for side in ax.spines.values():
        side.set_visible(False)
    ax.grid(axis="y", color=RULE, lw=0.8)
    ax.set_axisbelow(True)
    dollars = [125, 250, 500, 1000, 2000, 4000, 8000, 16000]
    ax.set_xticks(dollars, [f"\\${v:,}" for v in dollars])
    ax.set_xticks([], minor=True)
    ax.set_yticks(range(70, 86, 5))
    ax.tick_params(length=0, labelcolor=QUIET, labelsize=11.5)

    for i, (name, d) in enumerate(df[df["Country"] != "USA"].groupby("Country")):
        path(ax, d, PEER, 1.2, 3.8, zorder=2 + i)
        ax.plot(*then.loc[name], "o", ms=8, color=PEER, mec=GROUND, mew=1.2, zorder=12)
        ax.annotate(
            NAMES.get(name, name), end.loc[name], (6, 0), textcoords="offset points",
            va="center", fontsize=12.5, color=QUIET, fontweight="semibold",
        )  # fmt: skip
    path(ax, df[df["Country"] == "USA"], US, 2.0, 7.0, zorder=14)
    for yr in (1970, 1980, 1990, 2000, 2010, MARK):
        ax.plot(*us.loc[yr], "o", ms=9, color=GROUND, mec=US, mew=2.4, zorder=20)
        ax.annotate(
            yr, us.loc[yr], (7, -14), textcoords="offset points", fontsize=12,
            color=US, fontweight="semibold", va="center", zorder=21,
        )  # fmt: skip
    ax.annotate(
        f"{last}, the first\npandemic year", us.loc[last], (4, -9), ha="center",
        va="top", textcoords="offset points", fontsize=11.5, color=US,
    )  # fmt: skip
    ax.text(4300, 74.9, "United States", fontsize=18, color=US, fontweight="bold")

    # --- The comparison, drawn within one year ---
    (jx, jy), (ux, uy) = then.loc["Japan"], us.loc[MARK]
    corner = dict(color=INK, lw=1.2, zorder=11)
    ax.plot([jx, jx, ux, ux], [jy + 0.25, 85.35, 85.35, uy + 0.45], **corner)
    ax.text(
        np.sqrt(jx * ux), 85.5, f"{jx / ux:.0%} of the spending", ha="center",
        fontsize=12.5, color=INK, fontweight="semibold",
    )  # fmt: skip
    ax.text(
        ux * 1.035, 83.6, f"{jy - uy:.1f} years\nlonger life", fontsize=12.5,
        color=INK, fontweight="semibold", va="center", linespacing=1.1,
    )  # fmt: skip
    ax.text(
        jx * 0.93, 85.5, f"Japan against the US in {MARK}:", ha="right", fontsize=12.5,
        color=INK,
    )  # fmt: skip

    # --- Title ---
    fig.text(
        0.036, 0.934, "The US pays the most and lives the shortest",
        fontsize=33, fontweight="bold", color=INK,
    )  # fmt: skip
    de = then.loc["Germany"]
    assert then["Spending_USD"].nlargest(2).index[1] == "Germany"
    fig.text(
        0.036, 0.862,
        f"Six rich countries, 1970 to {last}. In {MARK} the US spent "
        f"{ux / de['Spending_USD'] - 1:.0%} more on health per person than Germany, "
        "the next highest,\nand Americans lived "
        f"{de['Life_Expectancy'] - uy:.1f} years less than Germans.",
        fontsize=13.5, color=QUIET, linespacing=1.15,
    )  # fmt: skip
    ax.text(
        16500, 70.2, "Health spending per person, a year (log scale)", ha="right",
        fontsize=11.5, color=QUIET,
    )  # fmt: skip
    ax.text(112, 85.15, "Life expectancy at birth, years", fontsize=11.5, color=QUIET)
    fig.text(
        0.036, 0.018,
        "Dollars at purchasing power parity and the prices of each year, so compare "
        "countries within a year, not one country across years.\n"
        f"Dots mark {MARK}; dashes run to {last}. Lines thicken toward the present, "
        "and gaps are years without a figure. Source: OECD, via seaborn.",
        fontsize=9.5, color=QUIET,
    )  # fmt: skip

    # --- Save ---
    (ROOT / "figures").mkdir(exist_ok=True)
    for ext in ("png", "pdf"):
        fig.savefig(ROOT / f"figures/connected-path.{ext}", dpi=150, facecolor=GROUND)


if __name__ == "__main__":
    main()
