# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Beeswarm: most planets we have measured are a size our solar system does not have

Use when: 100 to 5,000 individuals on one value axis, where each one is a real thing
    a reader might look for, and the shape of the crowd is the finding.
Avoid when: there are tens of thousands of points (use a histogram or density), or
    many ties on a coarse scale (the swarm turns into columns; use a dot plot).
Technique: exact circle packing in plain numpy, worked out in inches so that dots
    just touch on any axis scale; the points to be named are packed last, which
    leaves them on the rim of the swarm where a label can reach them; a second,
    small set on the same axis as the comparison.
Adapt: DOT (inches) until the swarm fills the height, then the NAMED list. Pack in
    log units if the axis is log, as here.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.collections import EllipseCollection

ROOT = Path(__file__).resolve().parents[3]
for ttf in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(ttf)
plt.rcParams.update(
    {"font.family": ["Source Sans 3", "DejaVu Sans"], "pdf.fonttype": 42}
)

GROUND, INK, QUIET = "#eef2f5", "#14212e", "#5a6874"
ROCK, GAS = "#9a9189", "#b9a78c"  # smaller than Earth, larger than Neptune
BETWEEN = "#1f6391"  # one colour: the axis already gives the size
OURS = {  # equatorial radius over Earth's 6,378.1 km (NASA planetary fact sheets)
    "Mercury": 0.383,
    "Mars": 0.532,
    "Venus": 0.949,
    "Earth": 1.0,
    "Neptune": 3.883,
    "Uranus": 4.007,
    "Saturn": 9.449,
    "Jupiter": 11.209,
}
NAMED = [
    "Kepler-37 b", "TRAPPIST-1 e", "55 Cnc e", "K2-18 b", "HD 209458 b", "HAT-P-67 b",
]  # fmt: skip

W, H = 12.0, 9.0  # page, inches
X0, X1 = 0.55, 11.45  # inches, ends of the value axis
R0, R1 = 0.28, 31.0  # Earth radii at those ends
MID, DOT = 4.98, 0.053  # height of the swarm's spine; dot diameter
RAIL = 1.20  # height of the row that holds our own planets


def to_inch(radius):
    """Position on the log axis, in inches from the left edge of the page."""
    return X0 + (X1 - X0) * np.log(np.asarray(radius) / R0) / np.log(R1 / R0)


def swarm(xs, d):
    """Offset each circle of diameter d as little as possible without overlap."""
    ys = np.zeros(len(xs))
    for i in range(1, len(xs)):
        near = np.abs(xs[:i] - xs[i]) < d
        if not near.any():
            continue
        yn = ys[:i][near]
        reach = np.sqrt(d**2 - (xs[:i][near] - xs[i]) ** 2)
        options = np.concatenate([[0.0], yn + reach, yn - reach])
        free = (np.abs(options[:, None] - yn) >= reach - 1e-9).all(axis=1)
        options = options[free]
        ys[i] = options[np.abs(options).argmin()]
    return ys


df = pd.read_csv(ROOT / "data/raw/atlas/beeswarm.csv")
df["named"] = df["pl_name"].isin(NAMED)
# A shuffled order packs into an even crowd (sorted order leaves slanted rows). The
# stable sort then moves the named planets to the end of the queue.
df = df.sample(frac=1, random_state=1919).sort_values(
    "named", kind="stable", ignore_index=True
)
df["x"] = to_inch(df["pl_rade"])
df["y"] = MID + swarm(df["x"].to_numpy(), DOT * 1.04)
lo, hi = OURS["Earth"], OURS["Neptune"]
inside = df["pl_rade"].between(lo, hi, inclusive="neither")
print(
    f"{len(df)} planets, {inside.sum()} between ({inside.mean():.1%}), "
    f"y {df['y'].min():.2f} to {df['y'].max():.2f}"
)

fig = plt.figure(figsize=(W, H), facecolor=GROUND)
ax = fig.add_axes([0, 0, 1, 1], facecolor="none")
ax.set(xlim=(0, W), ylim=(0, H))
ax.axis("off")

face = np.select([inside, df["pl_rade"] <= lo], [BETWEEN, ROCK], GAS)
ax.add_collection(
    EllipseCollection(
        DOT, DOT, 0, units="xy", offsets=df[["x", "y"]], offset_transform=ax.transData,
        facecolors=face, lw=0, zorder=2,
    )
)  # fmt: skip

# --- our own planets on a rail under the swarm, same axis
for r in (lo, hi):
    ax.plot([to_inch(r)] * 2, [RAIL, H - 0.45], color=INK, lw=0.7, zorder=1)
ax.plot([X0, X1], [RAIL, RAIL], color="#aab6c0", lw=0.8, zorder=1)
for name, r in OURS.items():
    edge = name in ("Earth", "Neptune")
    # Ticks, not dots: Neptune and Uranus are closer than a dot is wide.
    ax.plot([to_inch(r)] * 2, [RAIL - 0.09, RAIL + 0.09], color=INK, lw=2.6, zorder=3)
    side = {
        "Venus": "right", "Earth": "left", "Neptune": "right", "Uranus": "left",
        "Saturn": "right", "Jupiter": "left",
    }  # fmt: skip
    ha = side.get(name, "center")
    ax.text(
        to_inch(r) + (name != "Venus") * {"right": -0.07, "left": 0.07}.get(ha, 0),
        RAIL + 0.17, name, fontsize=11.5, color=INK, ha=ha,
        weight="bold" if edge else "normal",
    )  # fmt: skip
for r in (0.5, 1, 2, 4, 10, 20):
    ax.text(
        to_inch(r), RAIL - 0.18, f"{r:g}", fontsize=10.5, color=QUIET, ha="center",
        va="top",
    )  # fmt: skip
ax.text(
    X0, RAIL - 0.18, "Radius, Earth = 1\n(log scale)", fontsize=10.5, color=QUIET,
    va="top", linespacing=1.0,
)  # fmt: skip
ax.text(
    to_inch(np.sqrt(lo * hi)), RAIL + 0.17, "none of ours here", fontsize=11.5,
    color=BETWEEN, ha="center", weight="bold",
)  # fmt: skip

# --- named planets: a ring on the dot, a hairline, and a reason to care
ratio = df.set_index("pl_name")["pl_rade"]["HAT-P-67 b"] / OURS["Jupiter"]
hours = df.set_index("pl_name")["pl_orbper"]["55 Cnc e"] * 24
WHY = {  # name: (label x and y in inches, alignment, words)
    "Kepler-37 b": (X0, 5.42, "left", "smaller than Mercury"),
    "TRAPPIST-1 e": (3.18, 5.93, "right", "in its star\u2019s temperate zone"),
    "55 Cnc e": (4.55, 2.05, "right", f"an {hours:.0f}-hour year"),
    "K2-18 b": (5.05, 8.42, "right", "methane in its air"),
    "HD 209458 b": (9.92, 6.60, "left", "first planet seen in transit"),
    "HAT-P-67 b": (X1, 5.52, "right", f"{ratio:.1f} Jupiters wide"),
}
for _, p in df[df["named"]].iterrows():
    tx, ty, ha, why = WHY[p["pl_name"]]
    ax.scatter(p["x"], p["y"], s=40, fc="none", ec=INK, lw=1.2, zorder=4)
    ax.text(tx, ty + 0.20, p["pl_name"], fontsize=11.5, weight="bold", color=INK, ha=ha)
    ax.text(tx, ty, why, fontsize=10.5, color=QUIET, ha=ha)
    print(p["pl_name"], p["pl_rade"], round(p["x"], 2), round(p["y"], 2))
hair = dict(color=INK, lw=0.7, zorder=3)
at = df.set_index("pl_name")[["x", "y"]].loc[NAMED]
for name in ("Kepler-37 b", "TRAPPIST-1 e", "HD 209458 b", "HAT-P-67 b"):
    ax.plot([at.x[name]] * 2, [at.y[name] + 0.06, WHY[name][1] - 0.07], **hair)
ax.plot(
    [at.x["55 Cnc e"], at.x["55 Cnc e"], 4.61],
    [at.y["55 Cnc e"] - 0.06, 2.25, 2.25],
    **hair,
)
ax.plot(
    [at.x["K2-18 b"], at.x["K2-18 b"], 5.11],
    [at.y["K2-18 b"] + 0.06, 8.62, 8.62],
    **hair,
)


# --- words, in the space the swarm leaves free
def stack(x, y, step, lines, **kw):
    """Lines at an exact step: from 3.11 on, matplotlib's leading varies by letter."""
    for k, line in enumerate(lines):
        ax.text(x, y - step * k, line, linespacing=0.7, **kw)


stack(
    X0, 8.36, 0.43,
    ["Most planets", "we\u2019ve measured", "are a size", "we don\u2019t have"],
    fontsize=27, color=INK, weight="bold",
)  # fmt: skip
ax.text(X0, 6.72, "Each dot is one planet.", fontsize=13, color=QUIET)
ax.text(7.0, 8.33, f"{inside.sum():,}", fontsize=32, color=BETWEEN, weight="bold")
# The notch between the two lobes is real, not noise: Fulton et al. 2017 found it.
valley = to_inch(1.8)
stack(
    valley - 0.10, 8.00, 0.21, ["The radius valley:", "fewer planets", "near 1.8"],
    fontsize=10.5, color=INK, ha="right",
)  # fmt: skip
rim = df.loc[df["pl_rade"].between(1.76, 1.84), "y"].max()
ax.plot([valley] * 2, [rim + 0.09, 8.11], **hair)
stack(
    7.0,
    7.95,
    0.255,
    [
        f"of {len(df):,} measured planets are",
        "wider than Earth and narrower",
        "than Neptune",
    ],
    fontsize=13,
    color=INK,
)
stack(
    7.0,
    2.50,
    0.23,
    [
        "Large planets on short orbits are the easiest to catch, so this",
        "is the crowd we have managed to see, not a fair sample.",
    ],
    fontsize=11.5,
    color=QUIET,
)
ax.text(
    X0,
    0.28,
    "Data: NASA Exoplanet Archive, composite table, 21 December 2026. Transiting "
    "planets with a measured radius; radii estimated from mass are left out.",
    fontsize=8.5,
    color=QUIET,
)

(ROOT / "figures").mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(ROOT / f"figures/beeswarm.{ext}", dpi=150, facecolor=GROUND)
