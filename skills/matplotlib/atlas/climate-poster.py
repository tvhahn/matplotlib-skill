# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Rising stripes: every year since 2015 has been warmer than every year before it.

Use when: one long yearly series has a level that recent values have left behind,
    and the figure has to work across a room as well as up close.
Avoid when: readers need exact values, or several series have to be compared; a line
    chart is quicker. The stripe floor is arbitrary, so never use it for amounts that
    are read as bar lengths.
Technique: full-bleed axes whose empty side carries the title; one colour scale on
    the stripes and on the months above them; a record line drawn only as far as the
    claim holds.
Adapt: the threshold (`FIRST`), the anchor values of the colour scale, then y limits.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.collections import LineCollection
from matplotlib.colors import LinearSegmentedColormap, Normalize

FIRST = 2015  # the claim: this year and all later ones beat all earlier ones
ROOT = Path(__file__).resolve().parents[3]
GROUND, INK, QUIET = "#f3f5f6", "#16222e", "#5b6873"
FLOOR, CEILING = -0.80, 2.02
LEFT = 0.045  # one left margin for every line of type, in figure widths

# Ends are dark and the middle is pale but never white: a mid-century stripe still
# has to stand off the ground. Anchors are (anomaly in degrees C, colour).
ANCHORS = [
    (-0.50, "#173f66"),
    (-0.25, "#4c86b4"),
    (-0.02, "#b3d0e2"),
    (0.05, "#e2dcd8"),
    (0.14, "#f3cbb2"),
    (0.45, "#e48a62"),
    (0.80, "#c63d2f"),
    (1.05, "#93152a"),
    (1.35, "#4f0720"),
]


def main():
    """Draw the poster. Saves figures/climate-poster.png and .pdf."""
    # --- Style Setup ---
    for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
        font_manager.fontManager.addfont(f)
    plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
    display = ["Source Serif 4 Display", "DejaVu Serif"]

    norm = Normalize(ANCHORS[0][0], ANCHORS[-1][0], clip=True)
    cmap = LinearSegmentedColormap.from_list(
        "warming", [(float(norm(v)), c) for v, c in ANCHORS]
    )

    # --- Data ---
    df = pd.read_csv(ROOT / "data/raw/atlas/climate-poster.csv")
    year = df.groupby("year")["anomaly_c"].agg(["mean", "size"])
    full = year[year["size"] == 12]["mean"]
    partial = year[year["size"] < 12]
    recent, earlier = full[full.index >= FIRST], full[full.index < FIRST]
    assert recent.min() > earlier.max(), "the title is no longer true"
    level = recent.min()

    # --- Plot ---
    fig = plt.figure(figsize=(8.4, 11.2), facecolor=GROUND)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_axis_off()
    ax.set_xlim(full.index.min() - 0.5, year.index.max() + 0.5)
    # Room below the floor for the years and the credit.
    ax.set_ylim(FLOOR - 0.24, CEILING)

    top = year["mean"]
    bars = ax.bar(
        top.index,
        top - FLOOR,
        bottom=FLOOR,
        width=1.0,
        color=cmap(norm(top)),
        linewidth=0,
        # Without this, neighbouring stripes show a hairline of ground between them.
        antialiased=False,
    )
    # A year that is not over yet must not look like a finished one.
    for yr, bar in zip(top.index, bars):
        if yr in partial.index:
            bar.set(alpha=0.45, antialiased=True)

    # Warm months as short ticks above their year: the weather around the climate.
    x, y = df["year"].to_numpy(), df["anomaly_c"].to_numpy()
    above = y > top.loc[x].to_numpy()
    x, y = x[above], y[above]
    ticks = np.stack([np.c_[x - 0.42, y], np.c_[x + 0.42, y]], axis=1)
    ax.add_collection(LineCollection(ticks, colors=cmap(norm(y)), linewidths=1.0))

    # --- The line no earlier year reaches ---
    margin = np.interp(LEFT, [0, 1], ax.get_xlim())
    ax.plot([margin, FIRST - 0.5], [level, level], color=INK, lw=0.9)
    ax.text(
        margin,
        level + 0.02,
        f"+{level:.2f} °C, the coolest year since {FIRST}",
        fontsize=11.5,
        color=INK,
        va="bottom",
    )
    ax.text(
        margin,
        level - 0.025,
        f"None of the {len(earlier)} years before {FIRST} reached this line",
        fontsize=11.5,
        color=QUIET,
        va="top",
    )

    # --- Scale, written on the stripes ---
    ax.axhline(0, color="white", lw=0.9)
    ax.text(
        margin,
        0.012,
        "0 is the average of 1951 to 1980",
        fontsize=10.5,
        color=INK,
        bbox=dict(facecolor=GROUND, edgecolor="none", pad=1.5),
    )
    for yr in range(1900, 2021, 20):
        ax.text(yr, FLOOR - 0.02, yr, ha="center", va="top", fontsize=10.5, color=INK)

    # --- Names at the top ---
    warm = full.idxmax()
    now, n = partial.index[-1], int(partial["size"].iloc[-1])
    month = pd.Timestamp(2000, n, 1).month_name()
    names = [
        (
            warm,
            full.max(),
            1.21,
            f"{warm}, the warmest full year: +{full.max():.2f} °C",
        ),
        (now, top[now], 1.41, f"{now}, to {month}: +{top[now]:.2f} °C"),
    ]
    for yr, height, y_label, words in names:
        ax.annotate(
            words,
            (yr - 0.3, height),
            xytext=(FIRST - 2.5, y_label),
            ha="right",
            va="center",
            fontsize=11.5,
            color=INK,
            arrowprops=dict(
                arrowstyle="-", color=INK, lw=0.7, relpos=(1, 0.5), shrinkA=4, shrinkB=0
            ),
        )

    # --- Title in the space the cool years leave ---
    # One text per line: matplotlib spaces the lines of a block by their own ink,
    # so a line with no descenders would sit closer to the next one.
    title = [
        f"Every year since {FIRST}",
        "has been warmer than",
        "every year before it",
    ]
    for i, line in enumerate(title):
        ax.text(
            LEFT - 0.003,  # the serif of a large E overhangs; pull it to the margin
            0.907 - i * 0.066,
            line,
            transform=ax.transAxes,
            family=display,
            fontsize=46,
            fontweight="semibold",
            color=INK,
        )
    ax.text(
        LEFT,
        0.013,
        "Each stripe is a year; each small tick is a month warmer than its year. "
        "Read the tops against the zero line: the floor is arbitrary.\n"
        f"The pale stripe is {now}, not yet complete. "
        "Source: NASA GISTEMP v4, land and ocean surface temperature.",
        transform=ax.transAxes,
        fontsize=9.5,
        color=QUIET,
    )

    # --- Save ---
    (ROOT / "figures").mkdir(exist_ok=True)
    for ext in ("png", "pdf"):
        fig.savefig(ROOT / f"figures/climate-poster.{ext}", dpi=150, facecolor=GROUND)


if __name__ == "__main__":
    main()
