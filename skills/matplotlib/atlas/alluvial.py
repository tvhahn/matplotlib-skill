# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Alluvial: a woman in third class was likelier to survive than a man in first.

Use when: the same people or things pass through three or four sets of
    categories, and the reader should follow groups from one to the next.
Avoid when: there are more than about 15 distinct paths, the order of the
    stages means nothing, or one rate per group is all that matters (use bars).
Technique: each ribbon is one closed Bezier path; it keeps the same order going
    in and out of a stage, so it never jumps; the fill is an image clipped to
    the path, which lets the colour strengthen towards the outcome.
Adapt: STAGES and the sort keys first. Sort each stage so that the ribbons you
    care about cross the fewest others.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager
from matplotlib.colors import LinearSegmentedColormap, to_rgb
from matplotlib.patches import PathPatch
from matplotlib.path import Path as Shape

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
SERIF = ["Source Serif 4 Display", "DejaVu Serif"]

SEA, PALE, QUIET = "#0f2231", "#f2f5f4", "#9fb4c0"
FOAM = "#8db4cd"  # a lighter blue, for words
LAMP, GOLD, BLUE = "#ffd772", "#d2a94f", "#2f4f64"  # title groups, lived, died
CLASSES = {1: "First", 2: "Second", 3: "Third"}
SEXES = {"female": "women", "male": "men"}
TITLE_GROUPS = {(3, "female"), (1, "male")}  # drawn brighter than the rest

df = pd.read_csv(ROOT / "data/raw/public/titanic.csv")
flows = df.groupby(["pclass", "sex", "survived"]).size().rename("n").reset_index()
flows["died"] = 1 - flows["survived"]  # sorts survivors to the top

# One entry per stage: x position, sort order, what makes a block, gap sizes.
# Stage 1, for example, sorts ribbons by sex, then outcome, then class, and leaves
# a gap of 84 people wherever the sex changes. So the women who lived come first,
# in class order, and leave the stage in the same order they entered it.
STAGES = [
    (0.0, ["pclass", "sex", "died"], ["pclass"], 40),
    (1.0, ["sex", "died", "pclass"], ["sex"], 84),
    (2.0, ["died", "sex", "pclass"], ["died"], 150),
]
THREAD = 3.5  # a hair of space between ribbons, so each stays countable
for k, (_, order, block, gap) in enumerate(STAGES):
    f = flows.sort_values(order)
    new_block = (f[block] != f[block].shift()).any(axis=1).cumsum() - 1
    above = f["n"].cumsum() - f["n"] + new_block * gap + np.arange(len(f)) * THREAD
    flows[f"y{k}"] = -above  # top edge of the ribbon at this stage
    flows[f"y{k}"] += (above + f["n"]).max() / 2  # centre every stage on zero


def ribbon(xs, tops, n):
    """One closed outline through every stage: out along the top, back below."""

    def edge(xs, ys):
        pts = [(xs[0], ys[0])]
        for x0, x1, y0, y1 in zip(xs, xs[1:], ys, ys[1:]):
            pts += [((x0 + x1) / 2, y0), ((x0 + x1) / 2, y1), (x1, y1)]
        return pts

    pts = edge(xs, tops) + edge(xs[::-1], [y - n for y in tops[::-1]])
    curve = [Shape.CURVE4] * (len(pts) // 2 - 1)
    codes = [Shape.MOVETO] + curve + [Shape.LINETO] + curve + [Shape.CLOSEPOLY]
    return Shape(pts + pts[:1], codes)


fig = plt.figure(figsize=(12, 9.4), facecolor=SEA)
ax = fig.add_axes([0.135, 0.06, 0.55, 0.715])
view = dict(xlim=(0, 2), ylim=(-548, 548))
ax.axis("off")

strip = np.linspace(0, 1, 1024)[None, :]
xs = [stage[0] for stage in STAGES]
flows["star"] = [k in TITLE_GROUPS for k in zip(flows["pclass"], flows["sex"])]
flows["star"] &= flows["survived"] == 1
# The dead first, then survivors over them, then the two groups in the title.
layers = flows.sort_values(["survived", "star", "n"], ascending=[True, True, False])
for z, r in enumerate(layers.itertuples(), start=2):
    end = LAMP if r.star else GOLD if r.survived else BLUE
    # Start halfway to the ground colour: the outcome is not decided yet.
    start = 0.5 * np.array(to_rgb(end)) + 0.5 * np.array(to_rgb(SEA))
    shape = ribbon(xs, [r.y0, r.y1, r.y2], r.n)
    ax.add_patch(PathPatch(shape, fc="none", ec=SEA, lw=3.5, zorder=z))
    image = ax.imshow(
        strip,
        extent=(0, 2, *view["ylim"]),
        aspect="auto",
        zorder=z,
        cmap=LinearSegmentedColormap.from_list("", [start, end], 1024),
    )
    image.set_clip_path(PathPatch(shape, transform=ax.transData))
ax.set(**view)

# Stage labels: the block's name and its size.
for c, name in CLASSES.items():
    b = flows[flows["pclass"] == c]
    y = (b["y0"].max() + (b["y0"] - b["n"]).min()) / 2
    ax.text(-0.05, y, f"{name} class", ha="right", va="bottom", fontsize=17, color=PALE)
    ax.text(
        -0.05,
        y - 6,
        f"{b['n'].sum()} people",
        ha="right",
        va="top",
        fontsize=12.5,
        color=QUIET,
    )
for s, name in SEXES.items():
    b = flows[flows["sex"] == s]
    ax.text(
        1,
        b["y1"].max() + 13,
        f"{b['n'].sum()} {name}",
        ha="center",
        fontsize=17,
        color=PALE,
    )
for lived, word, colour in [(1, "lived", LAMP), (0, "died", FOAM)]:
    b = flows[flows["survived"] == lived]
    ax.text(
        2.05,
        b["y2"].max() + 32,
        f"{b['n'].sum()} {word}",
        fontsize=22,
        weight="bold",
        color=colour,
    )

# One label per ribbon at the outcome. Crowded ones are pushed down and keep a
# hairline back to their ribbon. The title's two rates also sit on the ribbons.
flows["of"] = flows.groupby(["pclass", "sex"])["n"].transform("sum")
last = np.inf
for r in flows.sort_values("y2", ascending=False).itertuples():
    mid = r.y2 - r.n / 2
    y = last = min(mid, last - 38)
    ax.plot([2.015, 2.035, 2.065], [mid, mid, y], color=QUIET, lw=0.6, clip_on=False)
    name = f"{CLASSES[r.pclass]}-class {SEXES[r.sex]}"
    rate = f"{100 * r.n / r.of:.0f}%"
    look = dict(va="center", weight="bold" if r.star else "normal")
    ax.text(2.085, y, name, fontsize=13.5, color=PALE, **look)
    if r.star:
        ax.text(1.985, mid, rate, ha="right", fontsize=18, color=SEA, zorder=99, **look)
    if r.survived:
        ink = LAMP if r.star else GOLD
        ax.text(2.80, y, rate, ha="right", fontsize=14.5, color=ink, **look)
    count = f"{r.n} of {r.of}" if r.survived else f"{r.n}"
    ax.text(3.10, y, count, va="center", ha="right", fontsize=12, color=QUIET)

fig.text(
    0.035,
    0.962,
    "On the Titanic, a woman in third class was more\n"
    "likely to live than a man in first",
    family=SERIF,
    weight="semibold",
    fontsize=31,
    color=PALE,
    va="top",
    linespacing=0.9,
)
fig.text(
    0.036,
    0.836,
    f"Each ribbon is one group in this {len(df)}-passenger sample, "
    "as thick as the number of people in it.",
    fontsize=14,
    color=QUIET,
    va="top",
)
fig.text(
    0.036,
    0.022,
    f"Source: Titanic passenger data (seaborn-data copy), a sample of {len(df)} "
    "of the roughly 1,300 passengers aboard. No crew. Women and men include children.",
    fontsize=9,
    color=QUIET,
)

out = ROOT / "figures"
out.mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(out / f"alluvial.{ext}", dpi=150, facecolor=SEA)
