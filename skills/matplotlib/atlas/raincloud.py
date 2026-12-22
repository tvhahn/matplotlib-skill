# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Raincloud: the heavier penguin of a pair is usually the male, in three species

Use when: two groups to compare inside each of two to six categories, with roughly
    20 to 500 observations a group, and you owe the reader the raw data, the shape
    and the summary at once.
Avoid when: groups have fewer than about 15 points (show the points alone) or many
    thousands (the rain turns to fog). Never let the claim rest on the number of
    humps: that changes with BANDWIDTH.
Technique: two half violins on one baseline, one solid black and one solid white, so
    the overlap reads without transparency or colour; jitter from a low-discrepancy
    sequence, which spreads evenly and is the same on every run; the gap between the
    means drawn as a bar; a plain-words effect size, the share of random pairs in
    which one group wins, which needs no smoothing at all.
Adapt: BANDWIDTH in data units (print it), then the row anatomy constants.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager

ROOT = Path(__file__).resolve().parents[3]
for ttf in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(ttf)
plt.rcParams.update(
    {"font.family": ["Source Sans 3", "DejaVu Sans"], "pdf.fonttype": 42}
)

# Ice, feathers and bill: the ground is the only mid-tone, so black and white both
# stand off it, and the one hue is left for the comparison.
ICE, INK, SNOW, SOFT, BILL = "#a9c6d3", "#10181e", "#ffffff", "#2f4551", "#a83208"
BANDWIDTH = 0.12  # kg
CLOUD, GAP = 0.86, -0.13  # row anatomy: height of the tallest cloud; the gap bar
LANES = {"female": -0.31, "male": -0.47}
NAME_X, PAIR_X, STEP = 1.55, 7.20, 1.55  # text columns in kg; row spacing
JITTER = 0.105  # full height of one lane of rain

df = pd.read_csv(ROOT / "data/raw/public/penguins.csv").dropna(subset=["body_mass_g"])
unsexed = df["sex"].isna().sum()
df = df.dropna(subset=["sex"]).assign(kg=lambda d: d["body_mass_g"] / 1000)
x = np.linspace(2.3, 6.9, 900)


def density(values):
    k = np.exp(-0.5 * ((x[:, None] - values) / BANDWIDTH) ** 2)
    return k.sum(axis=1) / (len(values) * BANDWIDTH * np.sqrt(2 * np.pi))


def van_der_corput(n):
    """Evenly spread numbers in (0, 1): 1/2, 1/4, 3/4, 1/8, 5/8 ..."""
    return np.array(
        [int(f"{i:b}"[::-1], 2) / 2 ** len(f"{i:b}") for i in range(1, n + 1)]
    )


species = ["Gentoo", "Adelie", "Chinstrap"]
kg = {k: np.sort(g["kg"].to_numpy()) for k, g in df.groupby(["species", "sex"])}
unit = CLOUD / max(density(v).max() for v in kg.values())
top = (len(species) - 1) * STEP

fig = plt.figure(figsize=(10, 10.6), facecolor=ICE)
ax = fig.add_axes([0.05, 0.085, 0.90, 0.735], facecolor="none")
ax.set(xlim=(NAME_X, PAIR_X), ylim=(-0.62, top + CLOUD + 0.10))
for tick in (3, 4, 5, 6):
    ax.axvline(tick, color=SNOW, lw=0.8, alpha=0.55, zorder=0)

wins = {}
for i, name in enumerate(species):
    y0 = top - i * STEP
    f, m = kg[name, "female"], kg[name, "male"]
    for z, (v, fill) in enumerate(((m, INK), (f, SNOW)), start=1):
        h = density(v) * unit
        seen = h > 0.003
        ax.fill_between(x[seen], y0, y0 + h[seen], color=fill, lw=0, zorder=z)
        ax.plot(x[seen], y0 + h[seen], color=INK, lw=1.2, zorder=3)
    for sex, v, fill in (("female", f, SNOW), ("male", m, INK)):
        lane = y0 + LANES[sex] + (van_der_corput(len(v)) - 0.5) * JITTER
        ax.scatter(v, lane, s=19, color=fill, ec=INK, lw=0.6, zorder=3)

    # The comparison itself: from one mean to the other.
    a, b = f.mean(), m.mean()
    half = 1.96 * np.sqrt(f.var(ddof=1) / len(f) + m.var(ddof=1) / len(m))
    wins[name] = (m[:, None] > f).mean()
    ax.plot([a, b], [y0 + GAP] * 2, color=BILL, lw=3, solid_capstyle="butt", zorder=4)
    for end in (a, b):
        ax.plot([end] * 2, [y0 + GAP - 0.05, y0 + GAP + 0.05], color=BILL, lw=2)
    ax.text(
        b + 0.07, y0 + GAP, f"+{(b - a) * 1000:.0f} \u00b1 {half * 1000:.0f} g",
        fontsize=13, weight="bold", color=BILL, va="center",
    )  # fmt: skip
    print(
        f"{name}: {len(f)} F {a:.2f} kg, {len(m)} M {b:.2f} kg, "
        f"gap {(b - a) * 1000:.0f} +/- {half * 1000:.0f} g; "
        f"male heavier in {wins[name]:.1%} of pairs"
    )
    ax.text(NAME_X, y0 + 0.10, name, fontsize=21, weight="semibold", color=INK)
    ax.text(
        NAME_X, y0 - 0.02, f"{len(f)} females, {len(m)} males", fontsize=11.5,
        color=SOFT, va="top",
    )  # fmt: skip
    ax.text(
        PAIR_X, y0 + 0.10, f"{wins[name]:.0%}", fontsize=34, weight="bold", color=BILL,
        ha="right",
    )  # fmt: skip
    ax.text(
        PAIR_X, y0 - 0.02, "of random pairs" if i else "of random pairs,\nmale heavier",
        fontsize=11.5, color=SOFT, ha="right", va="top", linespacing=1.0,
    )  # fmt: skip

# --- the first row is the key
f, m = kg["Gentoo", "female"].mean(), kg["Gentoo", "male"].mean()
key = dict(fontsize=13, color=INK, weight="semibold", linespacing=1.0)
key["bbox"] = dict(fc=ICE, ec="none", pad=1)  # lifts the words off the gridlines
ax.text(4.22, top + 0.58, f"Females\naverage {f:.1f} kg", ha="right", **key)
ax.text(6.02, top + 0.55, f"Males\naverage {m:.1f} kg", **key)
ax.text(
    3.86, top + LANES["female"], "each dot is one bird", fontsize=11.5, color=SOFT,
    ha="right", va="center",
)  # fmt: skip

ax.set_xticks([3, 4, 5, 6], ["3 kg", "4", "5", "6"])
ax.set_yticks([])
ax.spines[:].set_visible(False)
ax.tick_params(length=0, labelsize=12, colors=SOFT, pad=2)

# --- words
fig.text(
    0.05, 0.931, "The heavier penguin is usually the male", fontsize=36, color=INK,
    weight="bold",
)  # fmt: skip
fig.text(
    0.05, 0.912,
    "Put a random male next to a random female of his species. Among Gentoos he is the "
    f"heavier\none {wins['Gentoo']:.0%} of the time. Among Chinstraps, where the sexes "
    f"overlap more, it is {wins['Chinstrap']:.0%}.",
    fontsize=14.5, color=SOFT, va="top", linespacing=1.08,
)  # fmt: skip
fig.text(
    0.05, 0.022,
    f"{len(df)} birds near Palmer Station, Antarctica, 2007 to 2009; {unsexed} "
    "of unknown sex left out. Red: gap between the averages, with its 95% interval.\n"
    f"Clouds: {BANDWIDTH * 1000:.0f} g Gaussian kernel. Data: Gorman, Williams "
    "and Fraser (2014), palmerpenguins, CC0.",
    fontsize=9, color=SOFT, linespacing=1.08,
)  # fmt: skip

(ROOT / "figures").mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(ROOT / f"figures/raincloud.{ext}", dpi=150, facecolor=ICE)
