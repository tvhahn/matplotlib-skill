# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Horizon chart: in Lagos almost every week since 2023 was warmer than normal.

Use when: a dozen or more long series share one unit and a meaningful zero, and the
    page gives each one only a sliver of height.
Avoid when: there are fewer than about eight series (plain lines are easier), when
    readers need values off the chart, or when they will not stop to learn the fold.
Technique: one clipped `fill_between` per band, all drawn from the same base; cold
    bands hang from the top of the row instead of being mirrored, so the sign survives
    in greyscale; a key that performs the fold on a real stretch of the data.
Adapt: `BAND` first (the smallest swing worth seeing should fill about a third of a
    row), then the number of colours and the order of the rows. If the row that makes
    the point is a quiet one, repeat it larger with its own band, as here.
"""

from pathlib import Path

import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager

ROOT = Path(__file__).resolve().parents[3]
INK, QUIET, RULE = "#1c2430", "#66707c", "#d9dee3"
WARM = ["#f7c4a8", "#ea8060", "#c93a35", "#7d0f24"]  # each band darker than the last
COLD = ["#bfd9ea", "#74acd3", "#2f75b0", "#12406f"]
BAND = 3.0  # degrees C folded into one row height
HIGH = 0.86  # share of the row that the data may use; the rest is air
STAR = "Lagos"
ZOOM = 0.5  # degrees C a band in the enlarged copy of that row
TALL = 2.6  # rows of height that the copy takes


def dense(dates, values, steps=8):
    """Points along the line between weeks.

    Folding only the weekly points would draw a false peak wherever the line crosses
    a band edge between two weeks, so the line is sampled finely before it is cut.
    """
    x = mdates.date2num(dates)
    fine = np.linspace(x[0], x[-1], (len(x) - 1) * steps + 1)
    return fine, np.interp(fine, x, values)


def horizon(ax, x, v, floor, high=HIGH, band=BAND):
    """Fold one series into the row that stands on `floor`."""
    for k, (warm, cold) in enumerate(zip(WARM, COLD)):
        # What is left of the value after k full bands, at most one band high.
        up = np.clip(v / band - k, 0, 1) * high
        down = np.clip(-v / band - k, 0, 1) * high
        kw = dict(linewidth=0, zorder=2 + k)
        ax.fill_between(x, floor, floor + up, color=warm, **kw)
        ax.fill_between(x, floor + high - down, floor + high, color=cold, **kw)


def key(fig, x, v, left, bottom):
    """How to read: the same stretch as an area chart, cut into bands, and folded."""
    w, gap, unit = 0.27, 0.055, 0.0185  # unit: height of one band on the page
    low, top = -8.0, 7.2  # just clears the stretch that is shown
    assert low < v.min() and v.max() < top
    heads = [
        "How to read: above and below normal,",
        f"cut into bands of {BAND:.0f} °C,",
        "laid in one row, cold from the top",
    ]
    for step, head in enumerate(heads):
        x0 = left + step * (w + gap)
        folded = step == 2
        zero = bottom - low / BAND * unit  # the folded row stands on the same line
        height, y0 = (unit, zero) if folded else ((top - low) / BAND * unit, bottom)
        ax = fig.add_axes([x0, y0, w, height])
        ax.set_axis_off()
        ax.set_xlim(x[0], x[-1])
        ax.set_ylim(*((0, 1) if folded else (low, top)))
        if folded:
            horizon(ax, x, v, 0, high=1)
        elif step == 0:
            ax.fill_between(x, 0, np.clip(v, 0, None), color=WARM[1], lw=0)
            ax.fill_between(x, 0, np.clip(v, None, 0), color=COLD[1], lw=0)
        else:
            for k in range(3):
                a, b = k * BAND, (k + 1) * BAND
                ax.fill_between(x, a, np.clip(v, a, b), color=WARM[k], lw=0)
                ax.fill_between(x, -a, np.clip(v, -b, -a), color=COLD[k], lw=0)
                ax.axhline(b, color="white", lw=1.2)
                ax.axhline(-b, color="white", lw=1.2)
        ax.axhline(0, color=INK, lw=0.8, clip_on=False)
        fig.text(x0, zero + (top / BAND + 0.45) * unit, head, fontsize=12, color=INK)


def main():
    """Draw the rows and the key. Saves figures/horizon.png and .pdf."""
    # --- Style Setup ---
    for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
        font_manager.fontManager.addfont(f)
    plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]

    # --- Data ---
    df = pd.read_csv(ROOT / "data/raw/atlas/horizon.csv", parse_dates=["week"])
    lat = df.groupby("city")["lat"].first().sort_values(ascending=False)
    weeks = df["week"].nunique()
    warm = df.groupby("city")["anomaly_c"].agg(lambda a: (a > 0).sum())
    assert warm.idxmax() == STAR, "the title is no longer true"

    # --- Plot ---
    fig = plt.figure(figsize=(10, 15.2), facecolor="white")
    ax = fig.add_axes([0.185, 0.185, 0.645, 0.695])
    ax.set_xlim(df["week"].min(), df["week"].max())
    ax.set_axis_off()
    side = ax.get_yaxis_transform()  # x in axes widths, y in rows

    # Rows are stacked from the bottom, south first, with room under the star row.
    rows, height = {}, 0
    for city in lat.index[::-1]:
        height += TALL if city == STAR else 0
        rows[city] = height
        height += 1
    ax.set_ylim(0, height)

    for city, d in df.groupby("city"):
        y, star = rows[city], city == STAR
        horizon(ax, *dense(d["week"], d["anomaly_c"]), y)
        ax.plot([0, 1], [y, y], transform=side, color=RULE, lw=0.7, zorder=1)
        mid, share = y + HIGH / 2, warm[city] / weeks
        style = dict(transform=side, va="center", color=INK if star else QUIET)
        style["fontweight"] = "bold" if star else "normal"
        ax.text(-0.083, mid, city, ha="right", fontsize=14 if star else 12, **style)
        where = f"{abs(lat[city]):.0f}°{'N' if lat[city] > 0 else 'S'}"
        ax.text(-0.012, mid, where, ha="right", fontsize=10, **style)
        # Bars start at half: with no warming, half the weeks would be above normal.
        x0, w = 1.025, 0.13
        ax.barh(
            mid, (share - 0.5) * 2 * w, left=x0, height=0.42, transform=side,
            color=WARM[2] if star else WARM[0], clip_on=False,
        )  # fmt: skip
        ax.text(1.235, mid, f"{share:.0%}", ha="right", fontsize=12, **style)
    ax.plot([x0, x0], [0, height], transform=side, color=QUIET, lw=0.8, clip_on=False)
    ax.text(
        x0, height + 0.15, "Weeks above normal\n(bars start at 50%)", transform=side,
        fontsize=10.5, color=INK, linespacing=1.1,
    )  # fmt: skip

    # --- The star row again, enlarged ---
    star = df[df["city"] == STAR]
    low, tall = rows[STAR] - TALL + 0.3, TALL - 0.55
    x, v = dense(star["week"], star["anomaly_c"])
    assert abs(v).max() < ZOOM * len(WARM)
    horizon(ax, x, v, low, high=tall, band=ZOOM)
    ax.text(
        -0.012, low + tall / 2,
        f"{STAR} again,\n{BAND / ZOOM:.0f} times finer:\n{ZOOM} °C a band",
        transform=side, ha="right", va="center", fontsize=11, color=INK,
        linespacing=1.1,
    )  # fmt: skip
    ax.add_patch(
        plt.Rectangle(
            (0, low - 0.08), 1, rows[STAR] + HIGH - low + 0.16, transform=side,
            fill=False, ec=INK, lw=1.4, zorder=20, clip_on=False,
        )
    )  # fmt: skip

    for yr in sorted(df["week"].dt.year.unique()):
        x = mdates.date2num(pd.Timestamp(yr, 1, 1))
        ax.plot([x, x], [0, height], color="white", lw=1.6, zorder=15)
        ax.text(
            max(x, ax.get_xlim()[0]) + 4, height + 0.15, yr, fontsize=12, color=INK,
            fontweight="semibold",
        )  # fmt: skip

    # --- Key ---
    demo = df[
        (df["city"] == "Chicago") & df["week"].between("2025-10-15", "2026-06-15")
    ]
    key(fig, *dense(demo["week"], demo["anomaly_c"]), 0.04, 0.056)

    # --- Title ---
    fig.text(
        0.04, 0.957, f"In {STAR}, almost every week is warmer than normal",
        fontsize=28.5, fontweight="bold", color=INK,
    )  # fmt: skip
    mean, least = star["anomaly_c"].mean(), star["anomaly_c"].min()
    fig.text(
        0.04, 0.913,
        f"{warm[STAR]} of the {weeks} weeks since January {df['week'].min().year} "
        f"were. The average was {mean:.1f} °C above normal and the coolest week "
        f"{-least:.1f} °C below it:\na small shift, but a steady one. Farther from the "
        "equator the swings are wilder and cold weeks are common.",
        fontsize=13, color=QUIET, linespacing=1.15,
    )  # fmt: skip
    far = df["anomaly_c"].abs().max()
    fig.text(
        0.04, 0.012,
        "Normal is the 1991 to 2020 average for the time of year. The darkest colour "
        f"starts at {BAND * 3:.0f} °C; the largest departure is {far:.1f} °C.\n"
        "Source: ERA5 reanalysis (Copernicus Climate Change Service), via Open-Meteo.",
        fontsize=9.5, color=QUIET,
    )  # fmt: skip

    # --- Save ---
    (ROOT / "figures").mkdir(exist_ok=True)
    for ext in ("png", "pdf"):
        fig.savefig(ROOT / f"figures/horizon.{ext}", dpi=150)


if __name__ == "__main__":
    main()
