# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "scipy"]
# ///
"""Before and after relief: Mount St. Helens lost its top 400 metres in one day.

Use when: one surface at two moments (terrain, a density, a loss landscape), and the
    news is what moved between them.
Avoid when: the change is small next to the surface itself; map the difference alone.
    With more than three moments use small multiples of the difference.
Technique: both sheets share one scale, one light and one window, so any difference on
    the page is a difference in the data; a second colour ramp, blended in through a
    soft mask, marks only the ground that moved and keeps its relief; an arrow and one
    sentence split over its two ends say cause and effect; level water found by growing
    a region from one seed point.
Adapt: put two aligned arrays in `before` and `after`, then set MOVED to several times
    the error between the two sources (here 7 m on ground that did not change). Set
    the seeds in `LAKES`, or remove them.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib import font_manager as fm
from matplotlib.colors import LinearSegmentedColormap, to_rgb
from matplotlib.patheffects import withStroke
from scipy.ndimage import gaussian_filter, label, shift, zoom

ROOT = Path(__file__).resolve().parents[3]
for f in (Path(__file__).resolve().parents[1] / "fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams["pdf.fonttype"] = 42

STEP = 100  # metres of height per sheet
MOVED = 20  # metres; a smaller change is left in the colours of the land
SUMMIT = {"before": 2950, "after": 2550}  # metres, US Geological Survey
CLIMB = LinearSegmentedColormap.from_list(
    "climb",
    ["#12333A", "#1D4B47", "#2F6650", "#568257", "#8A9F68", "#BDBB8E", "#CFCBB8",
     "#C9D6DA", "#DCE8EE", "#EEF5F9", "#FFFFFF"],
)  # fmt: skip
HOT = LinearSegmentedColormap.from_list(
    "hot", ["#C9471F", "#DB5A26", "#EA7134", "#F39455", "#F8BC8C", "#FBDCC2"]
)
GROUND, PALE, DARK, WATER = "#0C2126", "#F2F6F5", "#0B2A30", "#6FB7D6"
# A point on each lake, in metres east and north (UTM zone 10). The slide pushed
# Spirit Lake up and dammed two streams, which made Coldwater and Castle lakes.
SPIRIT, COLDWATER, CASTLE = (566500, 5124300), (558490, 5127920), (555850, 5122160)
LAKES = {"before": [SPIRIT], "after": [SPIRIT, COLDWATER, CASTLE]}

# ---------------------------------------------------------------- data
grid = np.load(ROOT / "data/raw/atlas/relief-before-after.npz")
raw = {k: grid[f"{k}_m"].astype(float) for k in ("before", "after")}
west, east = grid["west_east"]
south, north = grid["south_north"]
cell = float(grid["metres_per_cell"])
UP = 2.4  # enlarge the grid so that the cut edges come out smooth in print
z = {k: zoom(gaussian_filter(v, 0.7), UP, order=3) for k, v in raw.items()}
h, w = z["before"].shape
levels = np.arange(800, 2901, STEP)

change = gaussian_filter(z["after"] - z["before"], 3)
patch, _ = label(np.abs(change) > MOVED)
big = np.bincount(patch.ravel()) > 4000  # drop specks, which are map error
big[0] = False
moved = np.clip(gaussian_filter(big[patch].astype(float), 1.5) * 1.6 - 0.3, 0, 1)


# ---------------------------------------------------------------- paint the sheets
def paint(z, hot):
    """Stack one sheet per level; `hot` (0 to 1) swaps in the second colour ramp."""
    slope = np.maximum(np.hypot(*np.gradient(z)), 2)
    land = CLIMB(np.linspace(0, 1, len(levels) + 1))[:, :3]
    fire = HOT(np.linspace(0, 1, len(levels) + 1))[:, :3]
    hot = hot[..., None]
    page = land[0] * (1 - hot) + fire[0] * hot
    for level, cool, warm in zip(levels, land[1:], fire[1:]):
        m = np.clip((z - level) / slope + 0.5, 0, 1)
        # Two shadows: a tight one where the sheet touches, a wide one for its height.
        for off, blur, dark in [(3.2, 2.4, 0.32), (11, 10, 0.34)]:
            shade = gaussian_filter(shift(m, off, order=1, mode="nearest"), blur)
            page = page * (1 - dark * shade[..., None])
        lit = np.clip(m - shift(m, 1.7, order=1, mode="nearest"), 0, 1)[..., None]
        sheet = cool * (1 - hot) + warm * hot
        sheet = sheet + (1 - sheet) * 0.35 * lit
        page = page * (1 - m[..., None]) + sheet * m[..., None]
    return page


def flood(page, raw, seed):
    """Paint the level surface around a seed point as water, sunk below the shore."""
    row, col = int((north - seed[1]) / cell), int((seed[0] - west) / cell)
    lake, _ = label(np.abs(raw - raw[row, col]) < 1.5)
    m = zoom(gaussian_filter((lake == lake[row, col]).astype(float), 0.7), UP, order=1)
    m = np.clip(m * 2.4 - 0.7, 0, 1)
    shade = gaussian_filter(shift(1 - m, 5, order=1, mode="nearest"), 5)[..., None]
    water = np.array(to_rgb(WATER)) * (1 - 0.45 * shade)
    return page * (1 - m[..., None]) + water * m[..., None]


# ---------------------------------------------------------------- page
W, H, EDGE, GAP = 16, 10.78, 0.45, 0.14  # inches
wide = (W - 2 * EDGE - GAP) / 2
fig = plt.figure(figsize=(W, H), facecolor=GROUND)
axes = {}
for i, when in enumerate(("before", "after")):
    page = paint(z[when], moved * i)
    for seed in LAKES[when]:
        page = flood(page, raw[when], seed)
    box = [(EDGE + i * (wide + GAP)) / W, 0.62 / H, wide / W, wide * h / w / H]
    ax = axes[when] = fig.add_axes(box)
    ax.imshow(np.clip(page, 0, 1), extent=(west, east, south, north), aspect="auto",
              interpolation="lanczos")  # fmt: skip
    ax.axis("off")


def say(when, x, y, words, ink=PALE, glow=DARK, **kw):
    soft = [withStroke(linewidth=3, foreground=(*to_rgb(glow), 0.55))]
    kw = dict(size=13, ha="center", va="center", linespacing=1.05) | kw
    axes[when].text(x, y, words, color=ink, path_effects=soft, **kw)


serif = dict(family="Source Serif 4")
for when in axes:
    say(when, west + 420, north - 480, when.capitalize(), size=24, weight=600,
        ha="left", va="top", **serif)  # fmt: skip
    say(when, 566500, 5124300, "Spirit\nLake", "#0D2F40", "#A9D8EA", style="italic",
        **serif)  # fmt: skip
new = dict(size=12.5, style="italic", **serif)
say("after", 558020, 5127660, "new\nlake", "#0D2F40", "#A9D8EA", **new)
say("after", 557080, 5122000, "new lake", "#D3EEF8", **new)
peak = dict(ink="#16323A", glow="#FFFFFF", size=17, weight="bold")
say("before", 562300, 5116440, f"{SUMMIT['before']:,} m", **peak)
say("after", 562700, 5114750, f"{SUMMIT['after']:,} m", **peak)
say("after", 562560, 5117350, "the north side\nslid away...", "#4A1605", "#F8BC8C",
    weight="semibold")  # fmt: skip
say("after", 561300, 5122900, "...and buried the valley", "#FFF3EA", "#8A2C10",
    size=15, weight="semibold")  # fmt: skip
axes["after"].annotate("", (562150, 5122300), (562480, 5118500), arrowprops=dict(
    arrowstyle="-|>,head_width=.42,head_length=.8", color="#FFF3EA", lw=2.6,
    connectionstyle="arc3,rad=0.12", shrinkA=0, shrinkB=0))  # fmt: skip
axes["before"].plot([west + 420, west + 5420], [south + 420] * 2, color=PALE, lw=2.2,
                    solid_capstyle="butt")  # fmt: skip
axes["before"].text(west + 420, south + 560, "5 km, north is up", color=PALE,
                    size=11.5)  # fmt: skip

# ---------------------------------------------------------------- words
lost = SUMMIT["before"] - SUMMIT["after"]
fig.text(EDGE / W, 1 - 0.36 / H, f"Mount St. Helens lost its top {lost} metres in one "
         "day", size=41, family="Source Serif 4 Display", weight=600, color=PALE,
         va="top")  # fmt: skip
line = dict(y=1 - 1.2 / H, size=15, va="top")
fig.text(EDGE / W, s="Washington State, 18 May 1980. Each sheet of paper is "
         f"{STEP} m of height.", color="#B9CACB", **line)  # fmt: skip
key = fig.text((EDGE + wide + GAP) / W, s="Orange: ", color="#F39455", weight="bold",
               **line)  # fmt: skip
end = key.get_window_extent(fig.canvas.get_renderer()).x1 / fig.bbox.width
fig.text(end, s=f"ground that dropped or rose by more than {MOVED} m.",
         color="#B9CACB", **line)  # fmt: skip
fig.text(EDGE / W, 0.2 / H, "Before: 1950s map contours, digitised by the US "
         "Geological Survey (Bard and Phillips-Netherton, 2024). After: the "
         "mountain in September 1980; the valley floor and lakes from later "
         "elevation. Heights: USGS.",
         size=9.5, color="#8FA6A8", va="bottom")  # fmt: skip

for ext in ("png", "pdf"):
    out = ROOT / "figures" / f"relief-before-after.{ext}"
    out.parent.mkdir(exist_ok=True)
    fig.savefig(out, dpi=150, facecolor=GROUND)
