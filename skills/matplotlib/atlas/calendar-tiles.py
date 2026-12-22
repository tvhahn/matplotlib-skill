# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Calendar heat map: in Seattle it rains on one July day in eleven.

Use when: daily data over a few years, where runs of days, weekdays and seasons
    matter more than exact values.
Avoid when: the question is about a trend or a total; a line or bars answer faster.
    Past about five years the tiles get too small to find a day.
Technique: rounded tiles from one PatchCollection; month outlines traced around the
    week grid as one stepped path, so the month in the title can take a heavy line;
    binned colours with a class of its own for zero.
Adapt: the bin edges and what a zero means; the month that gets the heavy outline;
    then the two events that are named.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.collections import PatchCollection
from matplotlib.patches import FancyBboxPatch, Polygon

ROOT = Path(__file__).resolve().parents[3]
INK, QUIET = "#1b2b3a", "#5d6b78"
DRY = "#f5e2a3"  # straw, the only warm colour on the page
EDGES = [0, 2, 5, 10, 25, np.inf]  # mm; rain is so skewed that equal bins hide it
WET = ["#c2dbe9", "#86b8d6", "#4a8dbb", "#1f5f94", "#0b2f57"]
GAP = 2.6  # rows of air between years, room for one line of type


def tile(x, y, size=0.86):
    """A rounded day tile centred on grid cell (x, y)."""
    pad = 0.18
    inner, at = size - 2 * pad, 0.5 - size / 2 + pad
    return FancyBboxPatch(
        (x + at, y + at), inner, inner, boxstyle=f"round,pad={pad},rounding_size=0.2"
    )


def outline(days, top):
    """Stepped border around a run of consecutive days in a Monday-first grid."""
    (c0, r0), (c1, r1) = days[["col", "row"]].iloc[[0, -1]].to_numpy()
    pts = [(c0, r0), (c0 + 1, r0), (c0 + 1, 0), (c1 + 1, 0), (c1 + 1, r1 + 1)]
    pts += [(c1, r1 + 1), (c1, 7), (c0, 7)]
    if r0 == 0:
        pts = [(c0, 0)] + pts[3:]
    return [(x, top + y) for x, y in pts]


def main():
    """Draw four years of tiles. Saves figures/calendar-tiles.png and .pdf."""
    # --- Style Setup ---
    for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
        font_manager.fontManager.addfont(f)
    plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]

    # --- Data ---
    df = pd.read_csv(ROOT / "data/raw/public/seattle_weather.csv", parse_dates=["date"])
    df["mm"], df["wet"] = df["precipitation"], df["precipitation"] > 0
    d = df["date"].dt
    df["year"], df["month"], df["row"] = d.year, d.month, d.day_of_week
    offset = pd.to_datetime(df["year"].astype(str) + "-01-01").dt.day_of_week
    df["col"] = (d.day_of_year - 1 + offset) // 7
    tops = {yr: i * (7 + GAP) for i, yr in enumerate(sorted(df["year"].unique()))}
    df["y"] = df["year"].map(tops) + df["row"]

    run = (df["wet"] != df["wet"].shift()).cumsum()
    dry_runs = df[~df["wet"]].groupby(run)
    spell = df[run == dry_runs.size().idxmax()]
    wettest = df.loc[df["mm"].idxmax()]
    share = df.groupby("month")["wet"].mean() * 100
    odds = {11: "eleven"}[round(100 / share[7])]  # fails if the title goes stale
    winter = {f"{share[m]:.0f}%" for m in (2, 12)}
    assert len(winter) == 1 and share.nlargest(2).index.isin([2, 12]).all()

    # --- Plot ---
    # Data units are tiles, so the axes must match the figure's shape exactly.
    width, height, unit = 60.0, 55.6, 0.177
    fig = plt.figure(figsize=(width * unit, height * unit), facecolor="white")
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(-4.0, width - 4.0)
    ax.set_ylim(height - 9.8, -9.8)
    ax.set_axis_off()

    level = np.digitize(df["mm"], EDGES, right=True)
    colour = np.array([DRY, *WET])[level]
    tiles = [tile(x, y) for x, y in zip(df["col"], df["y"])]
    ax.add_collection(PatchCollection(tiles, facecolor=colour, edgecolor="none"))

    for (yr, m), days in df.groupby(["year", "month"]):
        line = dict(ec=INK, lw=2.4, zorder=5) if m == 7 else dict(ec="#a9b3bb", lw=0.7)
        ax.add_patch(
            Polygon(outline(days, tops[yr]), fill=False, joinstyle="round", **line)
        )
    for yr, top in tops.items():
        ax.text(
            -0.8, top + 3.5, yr, rotation=90, ha="right", va="center",
            fontsize=17, fontweight="semibold", color=INK,
        )  # fmt: skip
    # The weeks shift by a day or two between years; one set of names serves them all.
    centre = df[df["year"] == 2013].groupby("month")["col"].mean() + 0.5
    for m, x in centre.items():
        name = pd.Timestamp(2000, m, 1).strftime("%B")
        weight, size = ("bold", 14) if m == 7 else ("normal", 11)
        ax.text(x, -0.6, name, ha="center", fontsize=size, fontweight=weight, color=INK)

    # --- The two named events, each on the line below its year ---
    a, b = spell["date"].iloc[[0, -1]]
    y = tops[a.year] + 7
    x0, x1 = spell["col"].min(), spell["col"].max() + 1
    ax.plot([x0, x0, x1, x1], [y + 0.35, y + 0.7, y + 0.7, y + 0.35], color=INK, lw=0.9)
    ax.text(
        (x0 + x1) / 2,
        y + 1.95,
        f"{len(spell)} days without rain, {a.day} {a:%B} to {b.day} {b:%B %Y}",
        ha="center",
        fontsize=11.5,
        fontweight="semibold",
        color=INK,
    )
    wx, wy, day = wettest["col"] + 0.5, wettest["y"] + 1, wettest["date"]
    ax.plot([wx, wx], [wy, wy + 0.75], color=INK, lw=0.9)
    ax.text(
        wx,
        wy + 1.95,
        f"Wettest day, {day.day} {day:%B %Y}: {wettest['mm']:.1f} mm",
        ha="center",
        fontsize=11.5,
        fontweight="semibold",
        color=INK,
    )

    # --- Months pooled: the claim, as one wet and dry bar under each month ---
    base = max(tops.values()) + 7 + 5.0
    for m, x in centre.items():
        w, weight = 3.7, "bold" if m == 7 else "normal"
        bar = dict(height=0.62, linewidth=0)
        ax.barh(base, w, left=x - w / 2, color=DRY, **bar)
        ax.barh(base, w * share[m] / 100, left=x - w / 2, color=WET[2], **bar)
        ax.text(
            x - w / 2, base - 0.75, f"{share[m]:.0f}%",
            fontsize=12, fontweight=weight, color=INK,
        )  # fmt: skip
    ax.text(
        0,
        base + 1.75,
        "Share of days with rain, all four years",
        fontsize=11,
        color=INK,
    )

    # --- Title and key ---
    ax.text(
        -0.1, -6.3, f"In Seattle it rains on one July day in {odds}",
        fontsize=36, fontweight="bold", color=INK,
    )  # fmt: skip
    ax.text(
        0,
        -3.7,
        f"In December and February it rains on {winter.pop()} of days, "
        f"{min(tops)} to {max(tops)}",
        fontsize=14,
        color=QUIET,
    )
    names = ["dry", "under 2", "2 to 5", "5 to 10", "10 to 25", "25+ mm"]
    for i, (c, name) in enumerate(zip([DRY, *WET], names)):
        x = 53 - 2.75 * (len(names) - i)
        ax.add_patch(
            FancyBboxPatch(
                (x + 0.32, -4.0), 2.31, 0.5, fc=c, ec="none",
                boxstyle="round,pad=0.18,rounding_size=0.2",
            )
        )  # fmt: skip
        ax.text(x + 1.45, -4.55, name, ha="center", fontsize=9.5, color=QUIET)
    ax.text(
        0,
        base + 3.6,
        "Source: NOAA daily observations for Seattle, via Vega Datasets. "
        "Each column is a week, Monday at the top.",
        fontsize=9.5,
        color=QUIET,
    )

    # --- Save ---
    (ROOT / "figures").mkdir(exist_ok=True)
    for ext in ("png", "pdf"):
        fig.savefig(ROOT / f"figures/calendar-tiles.{ext}", dpi=150)


if __name__ == "__main__":
    main()
