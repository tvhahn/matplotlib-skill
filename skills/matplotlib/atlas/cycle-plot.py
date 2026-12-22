# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Cycle plot: every month's traffic grew, and July's grew the most.

Use when: a seasonal series over several years, and the question is whether the
    seasons themselves are changing (does July grow faster than November?).
Avoid when: the order of events across the year matters, or there are fewer than
    about six cycles; then draw the plain series.
Technique: trails whose colour is blended with the sky by hand, because translucent
    segments show a seam at every joint; a hand-drawn marker turned to the heading of
    its own line in display space.
Adapt: the period (months, weekdays, hours) and the marker. A sober version drops the
    sky, the glow and the planes, and keeps the twelve runs, their averages and the
    scale. To ask whether the seasons themselves changed, use a log axis: equal growth
    is then an equal climb, and July's lead shrinks to a small one.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.collections import LineCollection
from matplotlib.colors import LinearSegmentedColormap, to_rgb
from matplotlib.markers import MarkerStyle
from matplotlib.path import Path as Outline

ROOT = Path(__file__).resolve().parents[3]
SKY = LinearSegmentedColormap.from_list("sky", ["#5d9ac3", "#2f6da3", "#123a66"])
WHITE, HAZE, SUN = "#ffffff", "#cfe1ee", "#ffd45e"
SPAN = (-0.5, 12.3)  # twelve months, with room for the scale on the left
Y0, Y1 = -8, 850  # thousands of passengers; the empty sky on top holds the title

# Right half of an airliner seen from above, nose up; the left half is its mirror.
HALF = [(0, 1), (0.07, 0.9), (0.1, 0.72), (0.1, 0.36), (0.98, -0.2), (0.98, -0.36)]
HALF += [(0.1, -0.1), (0.075, -0.62), (0.38, -0.84), (0.38, -0.97), (0, -0.86)]
PLANE = Outline(HALF + [(-x, y) for x, y in HALF[::-1]], closed=True)


def trail(ax, x, y):
    """A condensation trail: broad and faint when old, narrow and bright at the end."""
    t = np.linspace(0, 1, 160)
    xs, ys = (np.interp(t, np.linspace(0, 1, len(v)), v) for v in (x, y))
    pts = np.c_[xs, ys]
    segments = np.stack([pts[:-1], pts[1:]], axis=1)
    t, sky = t[1:, None], SKY((ys[1:] - Y0) / (Y1 - Y0))[:, :3]
    # (width when old, width when new, white when old, white when new)
    for old, new, a, b in ((26, 7, 0, 0.24), (14, 4, 0, 0.55), (1.8, 1.8, 0.8, 1)):
        white = a + (b - a) * t**1.5
        colours = sky * (1 - white) + np.array(to_rgb(WHITE)) * white
        widths = (old + (new - old) * t[:, 0]).round(2)
        ax.add_collection(
            LineCollection(
                segments, colors=colours, linewidths=widths, capstyle="round"
            )
        )


def plane(ax, x, y, size=25):
    """An airliner at the last point, flying along the last segment."""
    # The heading has to be measured in display space, not in data units.
    (xa, ya), (xb, yb) = ax.transData.transform(np.c_[x, y][-2:])
    heading = np.degrees(np.arctan2(yb - ya, xb - xa)) - 90
    marker = MarkerStyle(PLANE).rotated(deg=heading)
    ax.plot(x[-1], y[-1], marker=marker, ms=size, mfc=WHITE, mec="none")


def main():
    """Draw twelve trails. Saves figures/cycle-plot.png and .pdf."""
    # --- Style Setup ---
    for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
        font_manager.fontManager.addfont(f)
    plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]

    # --- Data ---
    df = pd.read_csv(ROOT / "data/raw/public/flights.csv")
    months = list(df["month"].unique())  # the file is in calendar order
    runs = df.pivot(index="year", columns="month", values="passengers")[months]
    first, last = runs.index[0], runs.index[-1]
    ratio = runs["Jul"] / runs["Nov"]
    grown = runs.loc[last] - runs.loc[first]
    mean = runs.mean()
    assert grown.min() > 0 and grown.idxmax() == "Jul", "the title is no longer true"
    assert round(mean["Jul"]) == round(mean["Aug"])

    # --- Plot ---
    fig = plt.figure(figsize=(12, 8.4), dpi=150)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(*SPAN)
    ax.set_ylim(Y0, Y1)
    ax.set_axis_off()
    ax.imshow(
        np.linspace(0, 1, 512)[:, None],
        extent=(*SPAN, Y0, Y1),
        origin="lower",
        cmap=SKY,
        aspect="auto",
    )

    for v in (200, 400, 600):
        # The top rule stops short of the key.
        ax.plot([0, 12 if v < 600 else 8.8], [v, v], color=WHITE, lw=0.7, alpha=0.28)
        ax.text(-0.04, v, v, ha="right", va="center", fontsize=10.5, color=HAZE)

    for i, m in enumerate(months):
        x = i + np.linspace(0.14, 0.80, len(runs))
        y = runs[m].to_numpy()
        trail(ax, x, y)
        ax.plot([i + 0.08, i + 0.92], [y.mean()] * 2, color=SUN, lw=1.6)

        plane(ax, x, y)
        loud = m in ("Jul", "Nov")
        ax.annotate(
            y[-1], (x[-1], y[-1]), (0, 15), textcoords="offset points", ha="center",
            fontsize=14 if loud else 11.5, color=WHITE if loud else HAZE,
            fontweight="bold" if loud else "normal",
        )  # fmt: skip
        if loud:
            ax.annotate(
                y[0], (x[0], y[0]), (0, -7), textcoords="offset points", ha="center",
                va="top", fontsize=14, color=WHITE, fontweight="bold",
            )  # fmt: skip
        name = pd.to_datetime(m, format="%b").strftime("%B")
        ax.text(
            i + 0.5, Y0 + 47, name, ha="center", fontsize=12.5, color=WHITE,
            fontweight="bold" if loud else "normal",
        )  # fmt: skip

    # --- How to read: January again, small, with its parts named ---
    ax.text(
        11.55, 785, "How to read", ha="right", fontsize=11.5, color=HAZE, style="italic"
    )
    y = runs["Jan"].to_numpy()
    x, y = 11.2 + np.linspace(0, 0.3, len(y)), 605 + 0.42 * (y - y[0])
    trail(ax, x, y)
    ax.plot([11.02, 11.48], [y.mean()] * 2, color=SUN, lw=1.6)
    plane(ax, x, y, size=17)
    for words, at in (
        (str(last), y[-1]),
        (f"{len(y)}-year average", y.mean()),
        (str(first), y[0]),
    ):
        colour = SUN if "average" in words else WHITE
        ax.text(10.92, at, words, ha="right", va="center", fontsize=11.5, color=colour)

    # --- Title ---
    fig.text(
        0.038, 0.905, "Every month grew, and July grew the most",
        fontsize=35, fontweight="bold", color=WHITE,
    )  # fmt: skip
    fig.text(
        0.038, 0.812,
        f"International airline passengers, thousands a month, {first} to {last}. "
        f"July carried {ratio[first]:.1f} times\nNovember’s passengers in {first} and "
        f"{ratio[last]:.1f} times in {last}. On average July and August tie, at "
        f"{mean['Jul']:.0f} thousand.",
        fontsize=14.5, color=HAZE, linespacing=1.15,
    )  # fmt: skip
    fig.text(
        0.038, 0.018,
        "Source: airline passenger series in Box and Jenkins, Time Series Analysis, "
        "via seaborn.",
        fontsize=9.5, color=WHITE,
    )  # fmt: skip

    # --- Save ---
    (ROOT / "figures").mkdir(exist_ok=True)
    for ext in ("png", "pdf"):
        fig.savefig(ROOT / f"figures/cycle-plot.{ext}", dpi=150)


if __name__ == "__main__":
    main()
