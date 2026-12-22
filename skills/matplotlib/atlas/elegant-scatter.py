# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Annotated scatter with rugs: two median men, 1 cm and 52 kg apart.

Use when: two measurements per individual, a few hundred individuals, and groups
    that overlap at the edges. The reader should see single people and the crowd.
Avoid when: there are thousands of points (use hexbins or density contours), or the
    groups sit on top of each other (use small multiples).
Technique: three stacked scatters (outline, white disc, translucent colour), so that
    only the outline of the whole crowd is drawn; the two groups that the claim compares
    are ringed and at full strength, the rest is pale; rug lanes outside the data;
    curves of equal BMI in place of a grid.
Adapt: change GROUPS first, then the two people groups in `jump` and `shot`. Disc size
    is a spare channel here: use it only for a variable that the claim needs.

The outline trick is from Nicolas P. Rougier, "Scientific Visualization: Python +
Matplotlib" (elegant-scatter.py, BSD licence).
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm
from matplotlib.colors import to_rgb
from matplotlib.patheffects import withStroke

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams.update({"font.size": 10, "pdf.fonttype": 42})
SERIF = ["Source Serif 4 Display", "DejaVu Serif"]
INK, SOFT, OUTLINE = "#1d2329", "#5f6973", "#8a959e"

# Rio's running track was blue; jumpers land on a mat, throwers aim at the grass.
GROUPS = {"distance": "#1c86c7", "high jump": "#f2a900", "throws": "#1f6b45"}
NAMES = {"distance": "#1670a8", "high jump": "#9a6500", "throws": "#1f6b45"}  # on white
XLIM, YLIM = (143, 211), (29, 171)
DISC = 46

df = pd.read_csv(ROOT / "data/raw/atlas/elegant-scatter.csv")
rng = np.random.default_rng(3)
# Heights and weights are whole numbers: spread them inside their own unit so that
# athletes with the same pair do not hide each other.
df["x"] = df.height + rng.uniform(-0.45, 0.45, len(df))
df["y"] = df.weight + rng.uniform(-0.45, 0.45, len(df))
men = df[df.sex == "M"]
jump, shot = men[men.group == "high jump"], men[men.event == "Shot Put"]


def tint(color, sex):
    """Women in a lighter tint of the event colour, men in the full colour."""
    c = np.array(to_rgb(color))
    return tuple(c if sex == "M" else c + (1 - c) * 0.5)


fig = plt.figure(figsize=(8.4, 9.4), facecolor="white")
ax = fig.add_axes((0.085, 0.092, 0.84, 0.74), xlim=XLIM, ylim=YLIM)

# Curves of equal body mass index are the grid.
h = np.linspace(*XLIM, 200)
for bmi in (18, 23, 30, 40):
    ax.plot(h, bmi * (h / 100) ** 2, color="#ccd3d9", lw=0.8, zorder=-30)
    x = 148.3  # the empty side of the cloud
    y = bmi * (x / 100) ** 2
    # The slope on screen, not in data units, sets the angle of the label.
    p = ax.transData.transform([(x - 1, bmi * ((x - 1) / 100) ** 2), (x, y)])
    angle = np.degrees(np.arctan2(*(p[1] - p[0])[::-1]))
    box = dict(fc="white", ec="none", pad=2)
    kw = dict(rotation=angle, ha="center", va="center", zorder=-29, bbox=box)
    ax.text(x, y, f"BMI {bmi}", fontsize=8, color=SOFT, **kw)

# Everybody, pale: one outline around the crowd, and colour builds up where it is dense.
face = [tint(GROUPS[g], sex) for g, sex in zip(df.group, df.sex)]
ax.scatter(df.x, df.y, s=DISC, fc="none", ec=OUTLINE, lw=1.4, zorder=-20)
ax.scatter(df.x, df.y, s=DISC, fc="white", ec="none", zorder=-10)
ax.scatter(df.x, df.y, s=DISC, fc=face, ec="none", alpha=0.42, zorder=-5)
# The two groups of the claim, ringed.
for d, g in [(jump, "high jump"), (shot, "throws")]:
    ax.scatter(d.x, d.y, s=DISC + 8, fc=GROUPS[g], ec=INK, lw=1.4, zorder=3)

# One lane of ticks per group, above and to the right of the axes. They stay clear of
# the scales, so that nobody reads a lane as a row of people.
for i, (g, color) in enumerate(GROUPS.items()):
    d, lane = df[df.group == g], 1.012 + i * 0.0165
    kw = dict(s=30, color=color, lw=0.6, alpha=0.55, clip_on=False)
    ax.scatter(
        d.x, [lane] * len(d), marker="|", transform=ax.get_xaxis_transform(), **kw
    )
    ax.scatter(
        [lane] * len(d), d.y, marker="_", transform=ax.get_yaxis_transform(), **kw
    )

halo = [withStroke(linewidth=3, foreground="white")]
for name, note, x, y, g, ha in [
    (
        "Distance runners",
        "5,000 m, 10,000 m, marathon",
        181.5,
        45.5,
        "distance",
        "left",
    ),
    ("High jumpers", "", 196.6, 65.2, "high jump", "left"),
    ("Throwers", "shot, discus, hammer", 174.5, 125.5, "throws", "right"),
]:
    kw = dict(ha=ha, path_effects=halo)
    ax.text(x, y, name, family=SERIF, size=17, weight=600, color=NAMES[g], **kw)
    ax.text(x, y - 3.7, note, size=9, color=SOFT, **kw)

# The claim, drawn where it happens: from one median man to the other.
a, b = (d[["height", "weight"]].median() for d in (jump, shot))
gap, x = b.weight - a.weight, (a.height + b.height) / 2
taller = a.height - b.height
kw = dict(color=INK, path_effects=halo)
ax.plot([x, 200.6], [(a.weight + b.weight) / 2] * 2, lw=0.8, zorder=18, **kw)
ax.plot([a.height, b.height], [a.weight, b.weight], lw=1.8, zorder=19, **kw)
end = dict(marker="D", ms=9, mfc="white", mec=INK, mew=1.8, ls="none", zorder=20)
ax.plot([a.height, b.height], [a.weight, b.weight], **end)
box = dict(fc="white", ec="none", pad=1)
ax.text(201, 101, f"{gap:.0f} kg", family=SERIF, size=25, weight=600, color=INK,
        va="center", bbox=box)  # fmt: skip
note = f"between the median\nmen ({len(jump)} jumpers,\n{len(shot)} shot putters)"
ax.text(201.1, 95.6, note, size=9, color=SOFT, va="top", linespacing=1, bbox=box)

ax.spines[["top", "right"]].set_visible(False)
ax.spines[["left", "bottom"]].set(color=INK, lw=0.8)
ax.set_xticks(range(150, 211, 10))
ax.set_yticks(range(40, 171, 20))
ax.tick_params(color=INK, labelcolor=INK, length=4)
ax.set_xlabel("Height (cm)", color=INK, labelpad=6)
ax.set_ylabel("Weight (kg)", color=INK, labelpad=4)

# Key: what the shade means, what the ring means.
key = fig.add_axes((0.155, 0.69, 0.25, 0.11), xlim=(0, 10), ylim=(0, 4.4))
key.axis("off")
for y, sex, name in [(3.6, "F", "Women"), (2.4, "M", "Men")]:
    for k, color in enumerate(GROUPS.values()):
        disc = dict(s=80, zorder=k)
        key.scatter(0.4 + k * 0.55, y, fc="white", ec=OUTLINE, lw=1.1, **disc)
        key.scatter(
            0.4 + k * 0.55, y, fc=tint(color, sex), ec="none", alpha=0.5, **disc
        )
    key.text(2.4, y, name, va="center", color=INK)
for x, g in [(0.4, "high jump"), (1.5, "throws")]:
    key.scatter(x, 1.2, s=80, fc=GROUPS[g], ec=INK, lw=1.4)
note = "Male high jumpers and\nmale shot putters"
key.text(2.4, 1.62, note, va="top", color=INK, linespacing=1)

title = f"{taller:.0f} cm apart in height, {gap:.0f} kg in weight"
fig.text(0.03, 0.947, title, family=SERIF, size=31, weight=600, color=INK)
subtitle = (
    f"At Rio 2016 the median male high jumper stood {a.height:.0f} cm and the median "
    f"male shot putter {b.height:.0f} cm.\nEach disc is one of {len(df)} athletes. "
    "The ticks along the top and the right repeat them, one lane a group."
)
fig.text(0.03, 0.905, subtitle, size=11.5, color=SOFT, va="center", linespacing=1.05)
source = (
    "Data: Olympic history 1896 to 2016, compiled by R. Griffin from "
    "sports-reference.com. Athletes with no recorded height or weight are left out."
)
fig.text(0.03, 0.014, source, size=7.5, color=SOFT)

for ext in ("png", "pdf"):
    fig.savefig(ROOT / f"figures/elegant-scatter.{ext}", dpi=150)
