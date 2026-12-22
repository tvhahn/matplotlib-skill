# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas", "scipy"]
# ///
"""Cut-paper relief map: Mount Baker falls 2,900 m in 8 km, shown in paper sheets.

Use when: a surface (terrain, density, a loss landscape) whose shape is the story.
Avoid when: readers must take exact values off it; use labelled contours or a heat map.
    Green, rock and ice tints also read as land cover, which they are not: here real
    glaciers reach down into the meadow colours.
Technique: every sheet is painted into one RGB array (shadow, sheet, lit edge), so 15
    layers cost one image; the shadow is the sheet's own mask, shifted away from the
    light and blurred (after N. P. Rougier, contour-dropshadow.py, BSD); the headline
    sits inside the map, on the largest flat area.
Adapt: swap in any 2-D array for `z`, then set STEP so that you get 8 to 16 sheets.
    Keep lightness rising with height, or the stack will look like holes. Place a
    summit from a survey, not from the grid's highest cell: averaging moved it 450 m.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm
from matplotlib.colors import LinearSegmentedColormap, to_rgb
from matplotlib.patches import Rectangle
from matplotlib.patheffects import withStroke
from scipy.ndimage import gaussian_filter, shift, zoom

ROOT = Path(__file__).resolve().parents[3]
for f in (Path(__file__).resolve().parents[1] / "fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams["pdf.fonttype"] = 42

STEP = 200  # metres of height per sheet
SUMMIT = 3286  # metres, US Geological Survey; the averaged grid tops out 3 m lower
LAKE = 218  # metres; everything lower on this map is the surface of Baker Lake
# Lake-dark forest, alpine meadow, rock, then ice: the climb in colour.
CLIMB = LinearSegmentedColormap.from_list(
    "climb",
    ["#12333A", "#1D4B47", "#2F6650", "#568257", "#8A9F68", "#BDBB8E", "#CFCBB8",
     "#C9D6DA", "#DCE8EE", "#EEF5F9", "#FFFFFF"],
)  # fmt: skip

# ---------------------------------------------------------------- data
grid = np.load(ROOT / "data/raw/atlas/relief-map.npz")
raw = grid["elevation_m"].astype(float)
west, east = grid["west_east"]
south, north = grid["south_north"]
names = pd.read_csv(ROOT / "data/raw/atlas/relief-map-names.csv").set_index("name")

UP = 4  # enlarge the grid so that the cut edges come out smooth in print
z = zoom(gaussian_filter(raw, 1.1), UP, order=3)
h, w = z.shape
pixel = float(grid["metres_per_pixel"]) / UP
levels = np.arange(np.ceil(raw.min() / STEP) * STEP, raw.max(), STEP)


# ---------------------------------------------------------------- paint the sheets
def mask(level):
    """1 where the sheet is, 0 where it is cut away, with a one-pixel soft edge."""
    return np.clip((z - level) / slope + 0.5, 0, 1)


slope = np.maximum(np.hypot(*np.gradient(z)), 0.5)
sheets = CLIMB(np.linspace(0, 1, len(levels) + 1))[:, :3]
page = np.ones((h, w, 3)) * sheets[0]
lake = np.clip((LAKE - z) / 2 + 0.5, 0, 1)[..., None]  # Baker Lake, printed on the base
page = page * (1 - lake) + np.array(to_rgb("#17404F")) * lake
for i, (level, colour) in enumerate(zip(levels, sheets[1:])):
    m = mask(level)
    # Two shadows: a tight one where the sheet touches, a wide one for its height.
    for (dy, dx), blur, dark in [((4, 4), 3, 0.34), ((15, 15), 13, 0.36)]:
        shade = gaussian_filter(shift(m, (dy, dx), order=0, mode="nearest"), blur)
        page *= 1 - dark * shade[..., None]
    lit = np.clip(m - shift(m, (2.2, 2.2), order=1, mode="nearest"), 0, 1)
    # The edge facing the light; faint on the lowest sheets, where it reads as a river.
    shine = [0.05, 0.14, 0.3, 0.45][min(i, 3)] * lit[..., None]
    sheet = colour + (1 - colour) * shine
    page = page * (1 - m[..., None]) + sheet * m[..., None]

# ---------------------------------------------------------------- page
SIZE = 13
fig = plt.figure(figsize=(SIZE, SIZE * h / w))
ax = fig.add_axes([0, 0, 1, 1])
ax.imshow(np.clip(page, 0, 1), extent=(0, w, h, 0), interpolation="lanczos")
ax.set(xlim=(0, w), ylim=(h, 0))
ax.axis("off")


def at(lon, lat):
    """Longitude and latitude to image pixels (the tiles are in Web Mercator)."""

    def merc(v):
        return np.arcsinh(np.tan(np.radians(v)))

    return (lon - west) / (east - west) * w, (
        (merc(north) - merc(lat)) / (merc(north) - merc(south)) * h
    )


DARK, PALE, ICE = "#16323A", "#F4F8F8", "#0B4468"


def place(name, dx=0, dy=0, ha="center", ink=DARK, dot=False, **kw):
    x, y = at(names.loc[name, "lon"], names.loc[name, "lat"])
    if dot:
        ax.plot(x, y, "o", ms=4.5, color=ink)
    soft = (1, 1, 1, 0.35) if ink != PALE else (0.05, 0.2, 0.2, 0.45)
    kw = dict(size=11.5, color=ink, ha=ha, va="center",
              path_effects=[withStroke(linewidth=2.2,
              foreground=soft)]) | kw  # fmt: skip
    ax.annotate(name, (x, y), (dx, dy), textcoords="offset points", **kw)


place("Colfax Peak", -8, 2, "right", dot=True)
place("Lincoln Peak", -8, -2, "right", dot=True)
place("Sherman Crater", -8, 0, "right", dot=True)
place("Hadley Peak", 8, 6, "left", dot=True)
place("Park Butte", -8, 0, "right", ink=PALE, dot=True)
for name, dx, dy in [("Skyline Divide", 4, 0), ("Grouse Ridge", 0, 0)]:
    place(name, dx, dy)
for name, dx, dy in [("Schriebers Meadow", 0, 0), ("Forest Divide", 22, -6)]:
    place(name, dx, dy, ink=PALE)
for name, dx, dy in [("Coleman Glacier", -14, 4), ("Roosevelt Glacier", 0, 0),
                     ("Mazama Glacier", 0, 0), ("Rainbow Glacier", 0, 0),
                     ("Park Glacier", 6, 0), ("Boulder Glacier", 14, -16),
                     ("Easton Glacier", 6, -8), ("Deming Glacier", -30, -10)
                     ]:  # fmt: skip
    place(name, dx, dy, ink=ICE, size=12, style="italic", weight="semibold",
          family="Source Serif 4", path_effects=[withStroke(linewidth=2.6,
          foreground=(1, 1, 1, 0.6))])  # fmt: skip

top_x, top_y = at(*names.loc["Mount Baker", ["lon", "lat"]])
yy, xx = np.indices(z.shape) + 0.5
far = np.where(z < levels[0], np.hypot(yy - top_y, xx - top_x), np.inf)
low_y, low_x = np.unravel_index(far.argmin(), z.shape)  # the nearest bit of dark base
reach = far.min() * pixel / 1000
ax.plot([top_x, low_x], [top_y, low_y], color=PALE, lw=1.6, path_effects=[
        withStroke(linewidth=3.4, foreground=(0.05, 0.2, 0.2, 0.55))])  # fmt: skip
ax.plot(low_x, low_y, "o", ms=6, mfc="none", mec=PALE, mew=1.6)
ax.text(top_x + 0.66 * (low_x - top_x), top_y + 0.66 * (low_y - top_y) - 14,
        f"{reach:.0f} km", size=14, weight="bold", color=PALE, va="bottom", ha="left",
        path_effects=[withStroke(linewidth=3, foreground=(0.05, 0.2, 0.2, 0.6))],
        )  # fmt: skip
ax.plot(top_x, top_y, "^", ms=9, color=DARK)
ax.annotate(f"Mount Baker\n{SUMMIT:,} m", (top_x, top_y), (0, 12), ha="center",
            textcoords="offset points", size=17, weight="bold", color=DARK,
            linespacing=0.95,
            path_effects=[withStroke(linewidth=3, foreground=(1, 1, 1,
            0.6))])  # fmt: skip

# ---------------------------------------------------------------- words, on the flat
left = 0.785 * w
say = dict(color=PALE, va="top", ha="left")
drop = round(SUMMIT - levels[0], -2)
ax.text(left, 0.664 * h, f"Mount Baker\nfalls {drop:,.0f} m\nin {reach:.0f} km",
        size=33, family="Source Serif 4 Display", weight=600, linespacing=0.84,
        **say)  # fmt: skip
ax.text(left, 0.797 * h,
        f"Washington State, in {len(levels)} sheets\nof paper on a dark base. A sheet "
        f"is\n{STEP} m of height; the base is all\nground below {levels[0]:.0f} m. The "
        "line runs\nto its nearest point.",
        size=11.5, **say)  # fmt: skip
ax.text(0.945 * w, 0.655 * h, "Baker Lake", size=12, style="italic", ha="center",
        color="#A9CBD8", family="Source Serif 4", va="bottom")  # fmt: skip

for i, colour in enumerate(sheets):  # the key is the stack itself, seen from the side
    tall = (0.006 + 0.0022 * i) * h
    ax.add_patch(Rectangle((left + i * 0.0112 * w, 0.924 * h - tall), 0.0112 * w, tall,
                           fc=colour, ec=PALE if i == 0 else "none",
                           lw=0.5))  # fmt: skip
ends = [(0, "under 400 m", "left"), (len(sheets) * 0.0112 * w, "over 3,200 m", "right")]
assert (levels[0], levels[-1]) == (400, 3200)
for dx, words, ha in ends:
    ax.text(left + dx, 0.928 * h, words, size=9.5, color=PALE, va="top", ha=ha)
ax.text(left, 0.988 * h, "Elevation: USGS 3DEP via AWS Terrain\nTiles, smoothed over "
        "about 40 m. Names:\nUSGS GNIS.", size=8, color="#A9C0C2",
        va="bottom")  # fmt: skip

km = 1000 / pixel
x0, y0 = 0.035 * w, 0.962 * h
ax.plot([x0, x0 + 5 * km], [y0, y0], color=PALE, lw=2.2, solid_capstyle="butt")
ax.text(x0, y0 - 14, "5 km, north is up", color=PALE, size=11, va="bottom")

for ext in ("png", "pdf"):
    out = ROOT / "figures" / f"relief-map.{ext}"
    out.parent.mkdir(exist_ok=True)
    fig.savefig(out, dpi=150)
