# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Star chart: seven of the 20 brightest stars share a tenth of the sky, round Orion.

Use when: positions on a dome or sphere seen from inside, with a horizon to orient by.
Avoid when: nobody will hold it overhead. East is on the left, which looks mirrored to
    anyone used to maps; for positions alone use a plain scatter of the same columns.
Technique: a page-wide night ground with the disc as one element of the layout; glow
    built from three stacked scatters; colour taken from each star's own B-V index; an
    image warped through the inverse projection (the Milky Way) under vector marks.
Adapt: WHEN, LAT and LON. The Moon and planets are stored for this one moment, so
    fetch them again from JPL Horizons (or drop them) if you change the time.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm
from matplotlib.collections import LineCollection
from matplotlib.colors import LinearSegmentedColormap, to_rgb
from matplotlib.patches import Circle, PathPatch
from matplotlib.path import Path as MplPath
from matplotlib.patheffects import withStroke
from matplotlib.textpath import TextPath

ROOT = Path(__file__).resolve().parents[3]
for f in (Path(__file__).resolve().parents[1] / "fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams["pdf.fonttype"] = 42

PAGE, SKY, HAZE = "#101A2B", "#0A1220", "#8FA6C4"
WHITE, SOFT, DIM = "#F3F1EA", "#A9B7C9", "#6E8098"
MOON = "#F7E7B4"
# Star colours by B-V index, toned down as the eye sees them: hot blue to cool orange.
STAR = LinearSegmentedColormap.from_list(
    "bv", ["#A9C4FF", "#D6E3FF", "#FFFFFF", "#FFF0CF", "#FFD39A", "#FFB375"]
)

# ---------------------------------------------------------------- where and when
WHEN = pd.Timestamp("2026-12-22 05:00")  # UTC = 10 pm on 21 December at UTC-7
LAT, LON = 49.28, -123.12  # Vancouver, British Columbia


def precess(ra, dec):
    """Turn J2000 coordinates (degrees) into those of WHEN (IAU 1976 angles)."""
    t = (WHEN - pd.Timestamp("2000-01-01 12:00")).total_seconds() / 86400 / 36525
    zeta, z, theta = np.radians(np.array([0.6406161, 0.6406161, 0.5567530]) * t)
    a, d = np.radians(ra) + zeta, np.radians(dec)
    x = np.cos(theta) * np.cos(d) * np.cos(a) - np.sin(theta) * np.sin(d)
    y = np.cos(d) * np.sin(a)
    w = np.sin(theta) * np.cos(d) * np.cos(a) + np.cos(theta) * np.sin(d)
    return np.degrees(np.arctan2(y, x) + z), np.degrees(np.arcsin(w))


days = (WHEN - pd.Timestamp("2000-01-01 12:00")).total_seconds() / 86400
SIDEREAL = (280.46061837 + 360.98564736629 * days + LON) % 360  # degrees


def sky(ra, dec):
    """x, y on the chart and altitude. Stereographic about the zenith, radius 1 at the
    horizon. North is up and east is LEFT, because the reader is looking up."""
    ra, dec = precess(np.asarray(ra, float), np.asarray(dec, float))
    h, d, p = np.radians(SIDEREAL - ra), np.radians(dec), np.radians(LAT)
    up = np.sin(p) * np.sin(d) + np.cos(p) * np.cos(d) * np.cos(h)
    north = np.cos(p) * np.sin(d) - np.sin(p) * np.cos(d) * np.cos(h)
    east = -np.cos(d) * np.sin(h)
    k = 1 / (1 + np.maximum(up, -0.98))
    return -east * k, north * k, np.degrees(np.arcsin(up))


# ---------------------------------------------------------------- data
DATA = ROOT / "data/raw/atlas"
stars = pd.read_csv(DATA / "winter-sky.csv", keep_default_na=False, na_values=[""])
stars["x"], stars["y"], stars["alt"] = sky(stars["ra"], stars["dec"])
lines = pd.read_csv(DATA / "winter-sky-lines.csv")
lines["x"], lines["y"], lines["alt"] = sky(lines["ra"], lines["dec"])
milky = np.load(DATA / "winter-sky-milkyway.npz")["level"].astype(float)
up = stars[stars["alt"] > 0]
HEXAGON = ["Sirius", "Procyon", "Pollux", "Capella", "Aldebaran", "Rigel"]

# How special is the patch round Orion? Take the round cap of sky, centred on the mean
# direction of seven bright stars, that just holds them, and its share of the sphere.
top20 = stars.nsmallest(20, "mag")
MOON_LIT = lines.set_index("name").loc["Moon", "lit_percent"]
crowd = top20[top20["name"].isin([*HEXAGON, "Betelgeuse"])]
a, d = np.radians(crowd["ra"]), np.radians(crowd["dec"])
v = np.c_[np.cos(d) * np.cos(a), np.cos(d) * np.sin(a), np.sin(d)]
mean = v.mean(axis=0) / np.linalg.norm(v.mean(axis=0))
patch = (1 - (v @ mean).min()) / 2
assert (len(crowd), round(patch, 1)) == (7, 0.1)  # the title says so in words

# ---------------------------------------------------------------- page and disc
fig = plt.figure(figsize=(15, 11.4), facecolor=PAGE)
ax = fig.add_axes([4.05 / 15, 0.15 / 11.4, 10.8 / 15, 11.1 / 11.4])
ax.set(xlim=(-1.12, 1.12), ylim=(-1.151, 1.151), aspect="equal")
ax.axis("off")
disc = ax.add_patch(Circle((0, 0), 1, fc=SKY, ec="none", zorder=0))

# Milky Way: for every pixel of the disc, ask which RA and Dec it looks at.
gx, gy = np.meshgrid(np.linspace(-1, 1, 1100), np.linspace(-1, 1, 1100))
r2 = gx**2 + gy**2
sin_alt, cos_alt = (1 - r2) / (1 + r2), 2 * np.sqrt(r2) / (1 + r2)
azim = np.arctan2(-gx, gy)
sin_d = np.sin(np.radians(LAT)) * sin_alt
sin_d += np.cos(np.radians(LAT)) * cos_alt * np.cos(azim)
hour = np.arctan2(-np.sin(azim) * cos_alt, np.cos(np.radians(LAT)) * sin_alt
                  - np.sin(np.radians(LAT)) * cos_alt * np.cos(azim))  # fmt: skip
ra_px = (SIDEREAL - np.degrees(hour) - 0.0128 * days / 365.25) % 360
dec_px = np.degrees(np.arcsin(np.clip(sin_d, -1, 1)))
glow = np.zeros_like(gx)
offsets = np.random.default_rng(1).normal(0, 1.1, (60, 2))  # soften the outline steps
for da, dd in offsets:
    row = np.clip(((dec_px + dd + 90) * 2).astype(int), 0, 359)
    col = ((ra_px + da / np.cos(np.radians(dec_px)).clip(0.05)) * 2).astype(int) % 720
    glow += milky[row, col] / len(offsets)
rgba = np.zeros((*glow.shape, 4))
rgba[..., :3] = to_rgb(HAZE)
rgba[..., 3] = np.clip(glow * 0.15, 0, 0.55)
rgba[..., 3] *= np.clip(np.degrees(np.arcsin(sin_alt)) / 9, 0, 1)  # lost in low haze
ax.imshow(rgba, extent=(-1, 1, -1, 1), origin="lower", zorder=1).set_clip_path(disc)
ax.set(xlim=(-1.12, 1.12), ylim=(-1.151, 1.151))

# ---------------------------------------------------------------- figures and stars
segments = []
for _, g in lines[lines["kind"] == "line"].groupby("part"):
    p = g[["x", "y"]].to_numpy()
    ok = g["alt"].to_numpy() > -30  # far below the horizon the projection blows up
    segments += [p[i : i + 2] for i in range(len(p) - 1) if ok[i] and ok[i + 1]]
web = LineCollection(segments, colors="#48607E", lw=0.8, zorder=2)
ax.add_collection(web)
web.set_clip_path(disc)

ring = stars.set_index("name").loc[[*HEXAGON, HEXAGON[0]], ["x", "y"]].to_numpy()
ax.plot(*ring.T, color=MOON, lw=2.1, ls=(0, (0.1, 2.2)), zorder=3,
        dash_capstyle="round")  # fmt: skip

size = 0.9 * 1.95 ** (5.5 - up["mag"])
tint = STAR((up["bv"].fillna(0.3) + 0.25) / 1.95)
bright = up["mag"] < 2.2
for grow, alpha in [(11, 0.05), (5, 0.09), (2.4, 0.18)]:
    ax.scatter(up["x"][bright], up["y"][bright], s=size[bright] * grow,
               c=tint[bright], alpha=alpha, lw=0, zorder=4)  # fmt: skip
ax.scatter(up["x"], up["y"], s=size, c=tint, lw=0, zorder=5)

halo = [withStroke(linewidth=2.4, foreground=SKY)]
SHOW = {  # constellations worth finding, with a nudge in points off their own stars
    "Orion": (-6, -14), "Taurus": (22, -14), "Gemini": (8, 0), "Auriga": (-4, 17),
    "Perseus": (0, 0), "Cassiopeia": (0, 12), "Andromeda": (4, 6), "Pegasus": (0, 0),
    "Aries": (8, 27), "Cetus": (0, 0), "Eridanus": (4, 56), "Lepus": (0, 14),
    "Canis Major": (36, -10), "Canis Minor": (-41, -16), "Ursa Major": (4, 12),
    "Ursa Minor": (-34, 6), "Draco": (0, 0), "Cepheus": (0, 0), "Cygnus": (26, -22),
    "Pisces": (0, 0), "Cancer": (0, 0), "Monoceros": (20, -14), "Lynx": (20, 10),
    "Camelopardalis": (0, 0),
}  # fmt: skip
for q in lines[(lines["kind"] == "label") & lines["name"].isin(SHOW)].itertuples():
    ax.annotate(" ".join(q.name.upper()), (q.x, q.y), SHOW[q.name], size=7.8,
                textcoords="offset points", ha="center", va="center", color=SOFT,
                alpha=0.85, path_effects=halo, zorder=6)  # fmt: skip
NAMED = {  # star: label offset in points, alignment
    "Sirius": (9, 7, "left"), "Capella": (8, 6, "left"), "Rigel": (8, 5, "left"),
    "Procyon": (-8, 6, "right"), "Betelgeuse": (-8, 4, "right"),
    "Aldebaran": (-9, 3, "right"), "Pollux": (-8, 4, "right"),
    "Castor": (3, 8, "left"), "Vega": (8, 5, "left"), "Deneb": (-7, 6, "right"),
    "Polaris": (8, 4, "left"),
}  # fmt: skip
for name, (dx, dy, ha) in NAMED.items():
    q = stars.set_index("name").loc[name]
    ax.annotate(name, (q["x"], q["y"]), (dx, dy), textcoords="offset points", ha=ha,
                size=10.5, color=WHITE, path_effects=halo, zorder=7)  # fmt: skip

italic = dict(family="Source Serif 4", style="italic", color=MOON, zorder=9)
WANDERERS = {  # area, label offset, label; Uranus at its true size, ringed to be found
    "Moon": (300, 13, -4, "Moon"), "Saturn": (60, 9, -4, "Saturn"),
    "Uranus": (0.9 * 1.95 ** (5.5 - 5.6), 9, -9, "Uranus (binoculars)"),
}  # fmt: skip
for q in lines[(lines["kind"] == "planet") & (lines["alt"] > 0)].itertuples():
    s, dx, dy, words = WANDERERS[q.name]
    if q.name == "Uranus":
        ax.scatter(q.x, q.y, s=70, fc="none", ec=MOON, lw=0.9, zorder=8)
    else:
        ax.scatter(q.x, q.y, s=s * 3, c=MOON, alpha=0.12, lw=0, zorder=7)
    ax.scatter(q.x, q.y, s=s, c=MOON, lw=0, zorder=8)
    ax.annotate(words, (q.x, q.y), (dx, dy), size=11, textcoords="offset points",
                ha="left" if dx > 0 else "right", path_effects=halo,
                **italic)  # fmt: skip
jupiter = lines[lines["name"] == "Jupiter"].iloc[0]  # half a degree under the horizon,
assert -1 < jupiter["alt"] < 0  # which is as much as the air lifts it into view
ax.scatter(jupiter["x"], jupiter["y"], s=90, c=MOON, lw=0, zorder=10)
ax.annotate("Jupiter is\nrising", (jupiter["x"], jupiter["y"]), (-22, 0), size=11,
            textcoords="offset points", ha="right", va="center", linespacing=0.95,
            **italic)  # fmt: skip
side = ring[[0, 1]].mean(axis=0)
ax.annotate("Winter hexagon", side, (-10, 0), textcoords="offset points", size=11.5,
            rotation=90, ha="center", va="center", path_effects=halo,
            **italic)  # fmt: skip


# ---------------------------------------------------------------- compass ring
def bend(text, a, r, size, color, font):
    """Text along the circle of radius r, upright in both halves of the ring."""
    path = TextPath((0, 0), text, size=size, prop=font)
    v = path.vertices - [(path.vertices[:, 0].min() + path.vertices[:, 0].max()) / 2,
                         0.33 * size]  # fmt: skip
    sign = 1 if np.sin(a) > -0.05 else -1
    th, rad = a - sign * v[:, 0] / r, r + sign * v[:, 1]
    bent = np.c_[rad * np.cos(th), rad * np.sin(th)]
    ax.add_patch(PathPatch(MplPath(bent, path.codes), fc=color, lw=0, zorder=9))


ax.add_patch(Circle((0, 0), 1, fc="none", ec=SOFT, lw=1.1, zorder=9))
semi = fm.FontProperties(family="Source Sans 3", weight=600)
for az in range(0, 360, 5):  # azimuth runs clockwise on the ground, so left here
    a = np.radians(90 + az)
    out = 1.022 if az % 10 == 0 else 1.012
    ax.plot(np.cos(a) * np.array([1, out]), np.sin(a) * np.array([1, out]),
            color=DIM, lw=0.8)  # fmt: skip
for i, word in enumerate(["NORTH", "NE", "EAST", "SE", "SOUTH", "SW", "WEST", "NW"]):
    big = i % 2 == 0
    bend(word, np.radians(90 + 45 * i), 1.062, 0.055 if big else 0.036,
         WHITE if big else SOFT, semi)  # fmt: skip


# ---------------------------------------------------------------- words
def say(y, text, **kw):
    kw = dict(size=13, color=SOFT, va="top") | kw
    fig.text(0.55 / 15, y / 11.4, text, **kw)


say(10.7, "Seven of the 20\nbrightest stars\nshare a tenth\nof the sky", size=42,
    color=WHITE, family="Source Serif 4 Display",
    weight=600)  # fmt: skip
say(7.2, "They stand round Orion. In the north\nthat patch is up for most of the "
"longest\n"
    "nights, because at the December\nsolstice it lies opposite the Sun.\n"
    "Six of the seven make the hexagon;\nthe seventh is Betelgeuse, inside it.",
    size=14)  # fmt: skip
say(4.98, "To use it outside", color=WHITE, weight="semibold")
say(
    4.73,
    "Face any direction and hold the\npage up with that edge at the\nbottom. The "
    f"centre is overhead.\nThe Moon, {MOON_LIT:.0f}% lit, will hide\nmany of the "
    "fainter stars.",
)
key = fig.add_axes([0.5 / 15, 2.18 / 11.4, 3.3 / 15, 0.8 / 11.4], facecolor="none")
key.set(xlim=(0, 3.3), ylim=(0, 0.8))
key.axis("off")
for i, m in enumerate(range(-1, 6)):
    key.scatter(0.16 + i * 0.4, 0.36, s=0.9 * 1.95 ** (5.5 - m), color=WHITE, lw=0)
    key.text(0.16 + i * 0.4, 0.0, f"{m}".replace("-", "\N{MINUS SIGN}"), size=9.5,
             color=SOFT, ha="center")  # fmt: skip
say(3.08, "Star magnitude (smaller is brighter)", size=11)
say(1.85, "Vancouver, British Columbia (49.28° N,\n123.12° W), 21 December "
    "2026, 10 pm\n"
    "(UTC\N{MINUS SIGN}7, all year since March 2026). Moon\nand planets not to scale. "
    "Stars to\nmagnitude 6.5, tinted by B\N{MINUS SIGN}V colour index.\n"
    "Data: HYG star database v4.1 (CC BY-SA\n4.0); constellation lines and Milky Way "
    "from\nd3-celestial (BSD); Moon and planets from\nNASA/JPL Horizons.",
    size=8.8, color="#8496AD")  # fmt: skip

for ext in ("png", "pdf"):
    out = ROOT / "figures" / f"winter-sky.{ext}"
    out.parent.mkdir(exist_ok=True)
    fig.savefig(out, dpi=150, facecolor=PAGE)
