# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "scipy"]
# ///
"""Track map with no base map: ships' logs draw the coastlines by themselves.

Use when: you have very many tracks or trips (ships, taxis, birds, cursors), and where
    they never go is as telling as where they do.
Avoid when: single tracks must be followed, or there are too few to fill the space; the
    gaps then look like missing data. Name a few gaps, or nobody sees the map.
Technique: tracks are added up as light on a pixel grid with one histogram per step
    along the segments, so 250,000 lines cost one image and never clog; brightness is
    the logarithm of the count while hue is the count-weighted mix of the groups; the
    colour key is the sentence under the title.
Adapt: change the window and COUNTRY. Set MAX_STEP to the furthest a thing can really
    travel in one time step, or bad positions will draw lines across the page.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib import font_manager as fm
from matplotlib.colors import to_rgb
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[3]
for f in (Path(__file__).resolve().parents[1] / "fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams["pdf.fonttype"] = 42

COUNTRY = [("Dutch", "#F7D35B"), ("British", "#FF8A5C"), ("Spanish", "#5CC8F2"),
           ("French", "#D9A6FF")]  # fmt: skip
SEA, PALE, SOFT = "#071521", "#F4EFE2", "#B9C6CF"
MAX_STEP = 4.5  # degrees a day, about 500 km: more than these ships could sail
MAX_GAP = 3  # days; a longer silence in the log is left open
WEST, EAST, SOUTH, NORTH = -100, 155, -58, 66
PER_DEGREE = 12.5  # pixels

# ---------------------------------------------------------------- data
logs = np.load(ROOT / "data/raw/atlas/ship-tracks.npz")
unit = float(logs["steps_per_degree"])
lat = np.cumsum(logs["lat_step"].astype(int)) / unit  # stored as steps, to pack small
lon = np.cumsum(logs["lon_step"].astype(int)) / unit
gap = logs["days_since_last"][1:].astype(int)  # 0 where a new logbook starts
flag = logs["country"][:-1]

dlat, dlon = np.diff(lat), np.diff(lon)
squeeze = np.cos(np.radians((lat[1:] + lat[:-1]) / 2))
near = np.hypot(dlat, dlon * squeeze) < MAX_STEP * gap
joined = (gap >= 1) & (gap <= MAX_GAP) & near & (np.abs(dlon) < 180)


# ---------------------------------------------------------------- tracks as light
h, w = int((NORTH - SOUTH) * PER_DEGREE), int((EAST - WEST) * PER_DEGREE)


def light(pick, steps=60):
    """Drop `steps` grains along every picked segment and count them per pixel."""
    total = np.zeros((h, w))
    for t in np.arange(steps) / steps:
        y, x = lat[:-1][pick] + t * dlat[pick], lon[:-1][pick] + t * dlon[pick]
        total += np.histogram2d(y, x, (h, w), ((SOUTH, NORTH), (WEST, EAST)))[0]
    return gaussian_filter(total, 0.75)


layers = [light(joined & (flag == i)) for i in range(len(COUNTRY))]
total = sum(layers)
hue = sum(n[..., None] * np.array(to_rgb(c)) for n, (_, c) in zip(layers, COUNTRY))
hue /= np.maximum(total, 1e-9)[..., None]
full = np.percentile(total[total > 0], 99.7)
glow = np.clip(np.log1p(total * 1.2) / np.log1p(full * 1.2), 0, 1)[..., None] ** 1.15
page = np.array(to_rgb(SEA)) * (1 - glow) + hue * glow
white = np.clip(glow - 0.8, 0, 1) * 2  # the busiest lanes burn out to white
page = page * (1 - white) + white

# ---------------------------------------------------------------- page
W = 18
fig = plt.figure(figsize=(W, W * h / w), facecolor=SEA)
ax = fig.add_axes([0, 0, 1, 1])
ax.imshow(page, extent=(WEST, EAST, SOUTH, NORTH), origin="lower", aspect="auto",
          interpolation="lanczos")  # fmt: skip
ax.axis("off")
for x, y, name in [(22, 5, "Africa"), (-60, -10, "South\nAmerica"),
                   (134, -25, "Australia"), (78, 22, "India")]:  # fmt: skip
    ax.text(x, y, name, color=PALE, size=13, style="italic", family="Source Serif 4",
            ha="center", alpha=0.9)  # fmt: skip

fig.text(0.515, 0.945, "The ships drew the coastlines", size=42, color=PALE, va="top",
         family="Source Serif 4 Display")  # fmt: skip
fig.text(0.516, 0.835, "No map is drawn here, only the positions written in the "
         "logbooks", size=15, color=SOFT, va="top")  # fmt: skip
x = 0.516
nl, uk, es, fr = COUNTRY
words = [("of ", SOFT), nl, (", ", SOFT), uk, (", ", SOFT), es, (" and ", SOFT), fr,
         (" ships, joined day by day.", SOFT)]  # fmt: skip
for word, ink in words:  # each word starts where the one before it ended
    t = fig.text(x, 0.795, word, color=ink, size=15, va="top",
                 weight="normal" if ink == SOFT else "bold")  # fmt: skip
    x = t.get_window_extent(fig.canvas.get_renderer()).x1 / fig.bbox.width
fig.text(0.985, 0.022, "CLIWOC 2.1 ship log database, mostly 1750 to 1855: "
         f"{len(lat):,} positions. Days up to {MAX_GAP} apart are joined.", size=10,
         color="#7F919D", ha="right")  # fmt: skip

for ext in ("png", "pdf"):
    out = ROOT / "figures" / f"ship-tracks.{ext}"
    out.parent.mkdir(exist_ok=True)
    fig.savefig(out, dpi=150, facecolor=SEA)
