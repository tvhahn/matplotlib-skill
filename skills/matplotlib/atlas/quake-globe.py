# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Double-hemisphere point map: ten years of earthquakes draw the plate boundaries.

Use when: thousands of events on the globe, and their arrangement is the message.
Avoid when: readers need rates by country or place names; use a choropleth or a table.
Technique: a tilted map projection in eight lines of numpy (Lambert azimuthal
    equal-area), so no cartopy; land filled correctly even when a polygon wraps round
    the far side; point size growing with energy while colour carries a second
    variable (depth).
Adapt: move CENTRE so that the seam falls where you have least data. No seam misses
    every plate edge; this one was found by trying a grid of tilted centres, and 2% of
    the quakes lie within 6 degrees of it (7% with the obvious centre, 160 W on the
    equator). Keep an equal-area projection whenever density is judged by eye.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm
from matplotlib.colors import LinearSegmentedColormap, PowerNorm
from matplotlib.patches import Circle, PathPatch
from matplotlib.path import Path as MplPath
from matplotlib.patheffects import withStroke

ROOT = Path(__file__).resolve().parents[3]
for f in (Path(__file__).resolve().parents[1] / "fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams["pdf.fonttype"] = 42

INK, QUIET = "#1F2A33", "#5B6872"
SEA, LAND, GRID = "#EAF0F3", "#CFD8DC", "#FFFFFF"
# Hot near the surface, cold and dark at depth; lightness falls all the way down.
DEPTH = LinearSegmentedColormap.from_list(
    "depth", ["#F0803C", "#D8433F", "#93226B", "#40196B", "#0B1033"]
)
NORM = PowerNorm(0.6, vmin=0, vmax=700)
ALPHA = 0.72
CENTRE = (116, 16)  # longitude, latitude; the other disc looks from the far side
CENTRES = {"left": (CENTRE[0] - 180, -CENTRE[1]), "right": CENTRE}
EDGE = np.sqrt(2)  # radius of one hemisphere in this projection


def project(lon, lat, centre):
    """Lambert azimuthal equal-area. Points past the rim land outside EDGE."""
    lon, lat = np.radians(np.asarray(lon) - centre[0]), np.radians(lat)
    lat0 = np.radians(centre[1])
    cos_c = np.sin(lat0) * np.sin(lat) + np.cos(lat0) * np.cos(lat) * np.cos(lon)
    k = np.sqrt(2 / np.maximum(1 + cos_c, 1e-9))
    x = k * np.cos(lat) * np.sin(lon)
    y = k * (np.cos(lat0) * np.sin(lat) - np.sin(lat0) * np.cos(lat) * np.cos(lon))
    return x, y, cos_c >= 0


def land_path(rings, centre):
    """One compound path for all land, with its fill repaired at the far side."""
    verts, codes = [], []
    for ring in rings:
        x, y, visible = project(ring[:, 0], ring[:, 1], centre)
        if not visible.any():
            continue
        verts += [np.c_[x, y]]
        # Land that surrounds the point opposite the centre comes out inside out: its
        # outline encloses everything that is NOT land. A big disc, wound the other
        # way, turns the fill the right way round again.
        far = (centre[0] + 360) % 360 - 180, -centre[1]
        if MplPath(ring).contains_point(far):
            t = np.linspace(0, 2 * np.pi, 200)
            area = np.sum(x[:-1] * y[1:] - x[1:] * y[:-1])
            verts += [3 * np.c_[np.cos(t), -np.sign(area) * np.sin(t)]]
    codes = [np.r_[1, np.full(len(v) - 1, 2)] for v in verts]
    return MplPath(np.concatenate(verts), np.concatenate(codes).astype(np.uint8))


# ---------------------------------------------------------------- data
quakes = pd.read_csv(ROOT / "data/raw/atlas/quake-globe.csv")
quakes = quakes.sort_values("depth_km")  # deep ones last: they are few and matter
land = pd.read_csv(ROOT / "data/raw/atlas/quake-globe-land.csv")
rings = [g[["lon", "lat"]].to_numpy() for _, g in land.groupby("ring")]

# How concentrated are they? Count in 16,200 cells of equal area (180 in longitude by
# 90 equal steps in sin(latitude)), then ask how few cells hold nine quakes in ten.
col = ((quakes["lon"] + 180) // 2).astype(int) % 180
row = ((np.sin(np.radians(quakes["lat"])) + 1) * 45).astype(int)
counts = np.sort(np.bincount(col * 90 + row, minlength=16200))[::-1]
share = (np.searchsorted(counts.cumsum(), 0.9 * len(quakes)) + 1) / 16200
cell_km = np.sqrt(510.1e6 / 16200)


def size(mag):
    """Marker area in points squared: nearly four times larger per unit of magnitude."""
    return 3.4 * 3.8 ** (np.asarray(mag) - 5)


# ---------------------------------------------------------------- figure
fig = plt.figure(figsize=(14, 9.6), facecolor="white")
halo = [withStroke(linewidth=2.2, foreground=SEA)]
PLATES = {  # name, longitude, latitude: set in the quiet middle of each plate
    "left": [("PACIFIC\nPLATE", -128, -4), ("NAZCA\nPLATE", -90, -20),
             ("NORTH\nAMERICAN\nPLATE", -92, 48), ("ANTARCTIC\nPLATE", -88, -68),
             ("SOUTH\nAMERICAN\nPLATE", -52, -12), ("AFRICAN\nPLATE", 1, 2)],
    "right": [("PACIFIC\nPLATE", 170, 8), ("EURASIAN\nPLATE", 102, 56),
              ("AUSTRALIAN\nPLATE", 128, -26), ("INDIAN\nPLATE", 79, 17),
              ("ANTARCTIC\nPLATE", 95, -58)],
}  # fmt: skip
GREAT = {  # the quakes of magnitude 8 and over: label offset in points
    "Kamchatka": (-66, 34), "Alaska": (-66, 18), "Tehuantepec": (-78, -14),
    "Fiji": (-8, 56), "Kermadec": (-66, -18), "Peru": (62, 14),
    "South Sandwich": (4, 50),
}  # fmt: skip

NOTES = {
    "left": [],
    "right": [
        ("Hawaii: a hot spot,\nnot a plate edge", (-155.0, 19.3), (-60, -34)),
        ("Where India pushes into\nAsia, the edge is a wide belt", (87, 34), (-52, 92)),
    ],
}

for side, centre in CENTRES.items():
    ax = fig.add_axes([0.025 if side == "left" else 0.505, 0.135, 0.47, 0.6855])
    ax.set(xlim=(-1.435, 1.435), ylim=(-1.435, 1.435), aspect="equal")
    ax.axis("off")
    rim = ax.add_patch(Circle((0, 0), EDGE, fc=SEA, ec="none", zorder=0))
    shape = PathPatch(land_path(rings, centre), fc=LAND, ec="none", zorder=1)
    ax.add_patch(shape)
    shape.set_clip_path(rim)
    ax.add_patch(Circle((0, 0), EDGE, fc="none", ec=INK, lw=0.9, zorder=5))
    line = np.linspace(-180, 180, 721)
    grid = [(line, np.full(721, lat)) for lat in range(-60, 90, 30)]
    grid += [(np.full(721, lon), line / 2) for lon in range(-180, 180, 30)]
    for lon, lat in grid:
        x, y, on = project(lon, lat, centre)
        ax.plot(np.where(on, x, np.nan), y, color=GRID, lw=0.6, zorder=2)

    x, y, on = project(quakes["lon"], quakes["lat"], centre)
    here = quakes[on].assign(x=x[on], y=y[on])
    ax.scatter(here["x"], here["y"], s=size(here["mag"]), c=here["depth_km"],
               cmap=DEPTH, norm=NORM, lw=0, alpha=ALPHA, zorder=3)  # fmt: skip
    for name, lon, lat in PLATES[side]:
        px, py, _ = project(lon, lat, centre)
        ax.text(px, py, name, ha="center", va="center", size=8.5, color=QUIET,
                family="Source Serif 4", linespacing=0.95, zorder=4)  # fmt: skip
    for q in here[here["mag"] >= 8].itertuples():
        name = next(n for n in GREAT if n in q.place)
        ax.scatter(q.x, q.y, s=size(q.mag), fc="none", ec=INK, lw=0.9, zorder=6)
        ax.annotate(f"{name} {q.date[:4]}\nM{q.mag}, {q.depth_km:.0f} km deep",
                    (q.x, q.y), GREAT[name],
                    textcoords="offset points", ha="center", va="center", size=9,
                    weight="semibold", color=INK, path_effects=halo, zorder=7,
                    linespacing=0.9,
                    arrowprops=dict(arrowstyle="-", color=INK, lw=0.7))  # fmt: skip

    # The two sights that do not fit the title, explained where they are.
    for words, (lon, lat), offset in NOTES[side]:
        px, py, _ = project(lon, lat, centre)
        ax.annotate(words, (px, py), offset, textcoords="offset points", size=9.5,
                    style="italic", color=INK, path_effects=halo, zorder=7,
                    ha="center", va="center",
                    arrowprops=dict(arrowstyle="-", color=INK, lw=0.7))  # fmt: skip

# ---------------------------------------------------------------- keys and words
ax = fig.add_axes([0.045, 0.092, 0.25, 0.016])
km = np.linspace(0, 700, 400)
ax.set_facecolor(SEA)  # the bar is see-through on the sea colour, just as the dots are
ax.imshow(km[None], cmap=DEPTH, norm=NORM, alpha=ALPHA, extent=(0, 700, 0, 1),
          aspect="auto")  # fmt: skip
ax.set(yticks=[], xticks=[0, 70, 300, 700], xticklabels=["0", "70", "300", "700 km"])
ax.tick_params(length=3, labelsize=9.5, colors=QUIET)
ax.spines[:].set_visible(False)
ax.set_title("Depth below the surface", loc="left", size=10.5, color=INK, pad=5)

ax = fig.add_axes([0.36, 0.055, 0.2, 0.075], xlim=(0, 10), ylim=(-1, 1))
ax.axis("off")
for x, m in zip([0.5, 2.4, 4.6, 7.4], [5, 6, 7, 8]):
    ax.scatter(x, 0.05, s=size(m), color=INK, lw=0)
    ax.text(x, -0.8, f"M{m}", ha="center", size=9.5, color=QUIET)
fig.text(0.363, 0.1155, "Magnitude", size=10.5, color=INK, va="baseline")

fig.text(0.045, 0.93, "Earthquakes draw the map of the plates", size=36, color=INK,
         family="Source Serif 4 Display", weight=600)  # fmt: skip
fig.text(0.045, 0.912,
         f"Every earthquake of magnitude 5 or more from 2016 to 2025: {len(quakes):,} "
         f"of them. Nine in ten fell in {100 * share:.0f}% of the Earth’s surface,\n"
         f"counted in cells {cell_km:.0f} km across. No boundary is drawn here: the "
         "quakes trace the plate edges.", size=13, color=QUIET, va="top")  # fmt: skip
fig.text(0.545, 0.128,
         "Dark dots, below 300 km,\nmark old ocean floor\nsinking into the mantle.",
         size=10.5, color=INK, va="top")  # fmt: skip
fig.text(0.955, 0.092,
         "Data: USGS earthquake catalogue; land from Natural Earth.\nLambert azimuthal "
         "equal-area projection, two halves of the globe.\n"
         "The share depends on the cells: 16,200 of equal area.",
         size=8.5, color=QUIET, ha="right",
         va="center", linespacing=1.0)  # fmt: skip

for ext in ("png", "pdf"):
    out = ROOT / "figures" / f"quake-globe.{ext}"
    out.parent.mkdir(exist_ok=True)
    fig.savefig(out, dpi=150)
