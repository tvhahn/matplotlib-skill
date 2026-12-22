# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib==3.11.2", "numpy", "pandas", "scipy", "pillow"]
# ///
"""Launch film: seven figures from the atlas draw themselves, in matplotlib only.

Every frame is one `fig.canvas.draw()`. It is drawn at twice the size and averaged
2 x 2, which steadies thin lines and small text in motion. ffmpeg only joins frames.

The motion is the data's own order: pulses in the order they arrived, sheets by
height, names, fuels and stripes by year, earthquakes by date, stars by brightness
while the sky turns from 5 pm to 10 pm.

    python film.py stills            start, middle and end of each scene
    python film.py render            all frames, then film.mp4
    python film.py render --half     quick 960 x 540 version for checking motion
    python film.py strip SCENE A B   contact sheet of consecutive frames

Scenes reuse the drawing code and data of skills/matplotlib/atlas/*.py.
"""

import os

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

import argparse
import subprocess
import sys
from functools import lru_cache
from multiprocessing import get_context
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.colors import LinearSegmentedColormap, Normalize, PowerNorm, to_rgb
from matplotlib.font_manager import FontProperties
from matplotlib.patches import Circle, PathPatch, Polygon, Rectangle
from matplotlib.path import Path as MplPath
from matplotlib.patheffects import withStroke
from matplotlib.textpath import TextPath
from PIL import Image
from scipy.ndimage import (
    affine_transform,
    gaussian_filter,
    map_coordinates,
    shift,
    zoom,
)

ROOT = Path(os.environ.get("MPL_SKILL_REPO", Path(__file__).resolve().parents[4]))
DATA = ROOT / "data/raw/atlas"
HERE = Path(__file__).resolve().parent
OUT = HERE.parent
FRAMES = OUT / "work" / "frames"

W, H, FPS, SS = 1920, 1080, 30, 2
for ttf in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    fm.fontManager.addfont(ttf)
plt.rcParams.update(
    {
        "font.family": ["Source Sans 3", "DejaVu Sans"],
        "axes.unicode_minus": False,
        "text.hinting": "none",
        "path.simplify": False,
    }
)
DISPLAY = dict(family="Source Serif 4 Display", weight=600)


# ---------------------------------------------------------------- small tools
def pt(px):
    """Film pixels to points (the page is 100 px to the inch)."""
    return px * 0.72


def clip01(x):
    return np.clip(x, 0.0, 1.0)


def span(t, a, b):
    """0 before a, 1 after b, linear between."""
    return clip01((np.asarray(t, float) - a) / (b - a))


def smooth(x):
    x = clip01(x)
    return x * x * x * (x * (6 * x - 15) + 10)


def out(x, p=3):
    """Fast start, soft landing."""
    return 1 - (1 - clip01(x)) ** p


def glide(x, a=0.12, b=0.45):
    """Constant speed with a short run-up (a) and a longer run-out (b)."""
    x = clip01(x)
    v = 1 / (1 - a / 2 - b / 2)
    up = v * x * x / (2 * a)
    flat = v * (x - a / 2)
    down = 1 - v * (1 - x) ** 2 / (2 * b)
    return np.where(x < a, up, np.where(x < 1 - b, flat, down))


def finely(path, step=2.0):
    """Cut an outline into short pieces, so that its straight strokes can bend too."""
    verts, codes = [], []
    for ring in path.to_polygons(closed_only=True):
        n = np.maximum(np.ceil(np.hypot(*np.diff(ring, axis=0).T) / step), 1)
        at = np.r_[0, np.cumsum(n)]
        k = np.arange(at[-1] + 1)
        verts.append(np.c_[np.interp(k, at, ring[:, 0]), np.interp(k, at, ring[:, 1])])
        codes.append(np.r_[1, np.full(len(k) - 2, 2), 79])
    return MplPath(np.concatenate(verts), np.concatenate(codes).astype(np.uint8))


class Scene:
    seconds = 3.5
    ground = "white"

    def __init__(self):
        self.fig = plt.figure(figsize=(W / 100, H / 100), facecolor=self.ground)
        self.page = self.axes(0, 0, W, H, zorder=50)
        self.page.set(xlim=(0, W), ylim=(H, 0))
        self.build()

    def axes(self, x, y, w, h, **kw):
        """Axes placed in film pixels from the top left corner."""
        ax = self.fig.add_axes([x / W, 1 - (y + h) / H, w / W, h / H], **kw)
        ax.set_facecolor("none")
        ax.axis("off")
        return ax

    def say(self, x, y, text, px, **kw):
        """Text in film pixels; y is the baseline."""
        kw = dict(va="baseline", ha="left") | kw
        return self.page.text(x, y, text, size=pt(px), **kw)

    def title(self, x, y, lines, px, color, lead=1.12):
        return [
            self.say(x, y + i * px * lead, s, px, color=color, **DISPLAY)
            for i, s in enumerate(lines)
        ]

    def frame(self, t, ss=SS):
        self.update(t)
        self.fig.set_dpi(100 * ss)
        self.fig.canvas.draw()
        a = np.asarray(self.fig.canvas.buffer_rgba())[..., :3]
        if ss == 1:
            return a.copy()
        h, w = a.shape[0] // ss, a.shape[1] // ss
        a = a.reshape(h, ss, w, ss, 3).astype(np.uint16).sum(axis=(1, 3))
        return ((a + ss * ss // 2) // (ss * ss)).astype(np.uint8)


# ---------------------------------------------------------------- 2. pulsar ridges
class Pulsar(Scene):
    seconds = 3.4
    ground = "#0c0d0f"
    LINE, QUIET, AVERAGE = "#f4f1ea", "#a3a39f", "#f0b13c"
    PERIOD, WINDOW, LIFT = 1.33730, 107, 0.26

    def build(self):
        self.p = np.loadtxt(DATA / "pulsar-ridges.csv", delimiter=",")[::-1]
        self.n, m = self.p.shape
        self.ms = np.linspace(0, self.WINDOW, m)
        x0, w = 700, 1150
        ax = self.stack = self.axes(x0, 22, w, 790)
        ax.set(xlim=(0, self.WINDOW), ylim=(-1.0, self.n * self.PERIOD + 6.5))
        self.fills, self.lines = [], []
        for k in range(self.n - 1, -1, -1):  # earlier pulses paint over later ones
            z = self.n - k
            f = ax.add_patch(
                Polygon(np.zeros((3, 2)), fc=self.ground, ec="none", zorder=z)
            )
            (ln,) = ax.plot([], [], color=self.LINE, lw=pt(2.1), zorder=z,
                            solid_joinstyle="round", solid_capstyle="round")  # fmt: skip
            self.fills.append(f), self.lines.append(ln)
        self.fills, self.lines = self.fills[::-1], self.lines[::-1]

        pr = self.prof = self.axes(x0, 838, w, 180)
        pr.set(xlim=(0, self.WINDOW), ylim=(-1.0, 23.5))
        self.first = self.p[: self.n // 2].mean(axis=0)
        self.last = self.p[self.n // 2 :].mean(axis=0)
        self.mean = self.p.mean(axis=0)
        self.under = pr.add_patch(
            Polygon(np.zeros((3, 2)), fc=self.AVERAGE, alpha=0.22, ec="none")
        )
        style = dict(lw=pt(4), solid_joinstyle="round", solid_capstyle="round")
        (self.b,) = pr.plot([], [], color=self.LINE, **style)
        (self.a,) = pr.plot([], [], color=self.AVERAGE, **style)

        self.title(70, 160, ["Every pulse", "is different."], 104, self.LINE)
        self.late = self.title(70, 896, ["The average", "is not."], 104, self.AVERAGE)

    def upto(self, y, u):
        """The trace as far as u (0 to 1), ending between samples."""
        s = u * (len(self.ms) - 1)
        i = int(s)
        if i >= len(self.ms) - 1:
            return self.ms, y
        f = s - i
        x_end = self.ms[i] + f * (self.ms[i + 1] - self.ms[i])
        y_end = y[i] + f * (y[i + 1] - y[i])
        return np.r_[self.ms[: i + 1], x_end], np.r_[y[: i + 1], y_end]

    def update(self, t):
        k = np.arange(self.n)
        begin = -0.72 + 1.80 * (k / (self.n - 1)) ** 0.92  # in order of arrival
        for i in k:
            u = float(smooth(span(t, begin[i], begin[i] + 0.75)))
            on = u > 0
            self.fills[i].set_visible(on), self.lines[i].set_visible(on)
            if not on:
                continue
            x, y = self.upto(i * self.PERIOD + self.p[i] * self.LIFT, u)
            self.lines[i].set_data(x, y)
            low = i * self.PERIOD - 1.6
            self.fills[i].set_xy(np.r_[np.c_[x, y], [[x[-1], low], [x[0], low]]])
        u = float(smooth(span(t, 1.55, 2.3)))
        for ln, y in ((self.a, self.first), (self.b, self.last)):
            ln.set_data(*(self.upto(y, u) if u > 0 else ([], [])))
        x, y = self.upto(self.mean, u)
        self.under.set_visible(u > 0)
        self.under.set_xy(np.r_[np.c_[x, y], [[x[-1], 0], [0, 0]]])
        for s in self.late:
            s.set_alpha(float(span(t, 1.55, 1.8)))


# ---------------------------------------------------------------- 1. relief map
class Relief(Scene):
    seconds = 3.5
    ground = "#12333A"
    STEP, SUMMIT, LAKE = 200, 3286, 218
    CLIMB = LinearSegmentedColormap.from_list(
        "climb",
        ["#12333A", "#1D4B47", "#2F6650", "#568257", "#8A9F68", "#BDBB8E", "#CFCBB8",
         "#C9D6DA", "#DCE8EE", "#EEF5F9", "#FFFFFF"],
    )  # fmt: skip
    DARK, PALE = "#16323A", "#F4F8F8"
    FIRST, GAP, FALL = -0.80, 0.150, 0.55  # seconds: first sheet, stagger, drop

    def build(self):
        g = np.load(DATA / "relief-map.npz")
        raw = g["elevation_m"].astype(float)
        west, east = g["west_east"]
        south, north = g["south_north"]
        names = pd.read_csv(DATA / "relief-map-names.csv").set_index("name")
        up = W / raw.shape[1]
        full = zoom(gaussian_filter(raw, 1.1), up, order=3)
        full = full[:, :W]
        self.top = top = int(0.262 * full.shape[0])
        self.z = z = full[top : top + H].astype(np.float32)
        metres = float(g["metres_per_pixel"]) / up
        self.levels = np.arange(np.ceil(raw.min() / self.STEP) * self.STEP,
                                raw.max(), self.STEP)  # fmt: skip
        self.slope = np.maximum(np.hypot(*np.gradient(z)), 0.5)
        self.sheets = self.CLIMB(np.linspace(0, 1, len(self.levels) + 1))[:, :3]
        self.sheets = self.sheets.astype(np.float32)
        page = np.ones((H, W, 3), np.float32) * self.sheets[0]
        lake = np.clip((self.LAKE - z) / 2 + 0.5, 0, 1)[..., None]
        page = page * (1 - lake) + np.array(to_rgb("#17404F"), np.float32) * lake
        self.done = [page]  # the pile after 0, 1, 2 ... sheets have landed
        for i in range(len(self.levels)):
            self.done.append(self.lay(self.done[-1], i, 1.0))
        self.im = self.page.imshow(page, extent=(0, W, H, 0), interpolation="nearest",
                                   zorder=0)  # fmt: skip
        self.page.set(xlim=(0, W), ylim=(H, 0))

        def at(lon, lat):
            def merc(v):
                return np.arcsinh(np.tan(np.radians(v)))

            y = (merc(north) - merc(lat)) / (merc(north) - merc(south))
            return (lon - west) / (east - west) * W, y * full.shape[0] - top

        self.peak = at(*names.loc["Mount Baker", ["lon", "lat"]])
        yy, xx = np.indices(full.shape) + 0.5
        far = np.where(full < self.levels[0],
                       np.hypot(yy - self.peak[1] - top, xx - self.peak[0]),
                       np.inf)  # fmt: skip
        ly, lx = np.unravel_index(far.argmin(), full.shape)
        self.low = (lx, ly - top)
        reach = far.min() * metres / 1000
        drop = round(self.SUMMIT - self.levels[0], -2)
        edge = (0.05, 0.2, 0.2, 0.55)
        (self.ray,) = self.page.plot([], [], color=self.PALE, lw=pt(4.5), zorder=5,
            path_effects=[withStroke(linewidth=pt(8), foreground=edge)])  # fmt: skip
        (self.end,) = self.page.plot(*self.low, "o", ms=pt(17), mfc="none",
                                     mec=self.PALE, mew=pt(4.5), zorder=6)  # fmt: skip
        f = 0.60
        self.km = self.say(self.peak[0] + f * (self.low[0] - self.peak[0]) + 8,
            self.peak[1] + f * (self.low[1] - self.peak[1]) - 22, f"{reach:.0f} km", 54,
            color=self.PALE, weight="bold", zorder=7,
            path_effects=[withStroke(linewidth=pt(7), foreground=edge)])  # fmt: skip
        (self.tri,) = self.page.plot(*self.peak, "^", ms=pt(24), color=self.DARK,
                                     mew=0, zorder=7)  # fmt: skip
        self.name = [
            self.say(
                self.peak[0],
                self.peak[1] - dy,
                s,
                px,
                ha="center",
                color=self.DARK,
                weight="bold",
                zorder=7,
                path_effects=[withStroke(linewidth=pt(6), foreground=(1, 1, 1, 0.6))],
            )  # fmt: skip
            for dy, s, px in ((74, "Mount Baker", 46), (30, f"{self.SUMMIT:,} m", 46))
        ]
        self.title(1408, 822, ["Mount Baker", f"falls {drop:,.0f} m",
                               f"in {reach:.0f} km"], 88, self.PALE,
                   lead=1.06)  # fmt: skip

    def lay(self, page, i, p):
        """Put sheet i on the page; p runs from 0 (held high up) to 1 (lying flat)."""
        m = np.clip((self.z - self.levels[i]) / self.slope + 0.5, 0, 1)
        lift = float(1 - out(p, 3))
        see = float(smooth(span(p, 0, 0.45)))
        if lift > 1e-3:  # nearer to the eye, so larger, about the middle of the frame
            s = 1 + 0.16 * lift
            c = np.array([H / 2, W / 2])
            m = affine_transform(m, [1 / s, 1 / s], c - c / s, order=1, mode="nearest")
        for d, blur, dark in ((4, 3, 0.34), (15 + 70 * lift, 13 + 26 * lift, 0.38)):
            # Blurring a half-size copy looks the same and is four times faster.
            small = m[::2, ::2]
            shade = gaussian_filter(shift(small, (d / 2, d / 2), order=1,
                                    mode="nearest"), blur / 2)  # fmt: skip
            shade = shade.repeat(2, 0).repeat(2, 1) if blur > 8 else gaussian_filter(
                shift(m, (d, d), order=0, mode="nearest"), blur)  # fmt: skip
            fade = 1 - 0.45 * lift if d > 4 else 1 - lift
            # No shadow seen through a sheet that is still fading in: that would flicker.
            seen = 1 - m * min(1.0, 4 * lift)
            page = page * (1 - dark * see * fade * (shade * seen)[..., None])
        lit = np.clip(m - shift(m, (2.2, 2.2), order=1, mode="nearest"), 0, 1)
        shine = [0.05, 0.14, 0.3, 0.45][min(i, 3)] * lit[..., None]
        sheet = self.sheets[i + 1] + (1 - self.sheets[i + 1]) * shine
        a = (m * see)[..., None]
        return (page * (1 - a) + sheet * a).astype(np.float32)

    def update(self, t):
        n = len(self.levels)
        p = [span(t, self.FIRST + i * self.GAP, self.FIRST + i * self.GAP + self.FALL)
             for i in range(n)]  # fmt: skip
        flat = sum(v >= 1 for v in p)
        page = self.done[flat]
        for i in range(flat, n):
            if p[i] > 0:
                page = self.lay(page, i, float(p[i]))
        self.im.set_data(np.clip(page, 0, 1))
        land = self.FIRST + (n - 1) * self.GAP + self.FALL
        a = float(span(t, land - 0.2, land))
        for s in (*self.name, self.tri):
            s.set_alpha(a)
            s.set_visible(a > 0)
        u = float(smooth(span(t, land - 0.05, land + 0.5)))
        (x0, y0), (x1, y1) = self.peak, self.low
        self.ray.set_data([x0, x0 + u * (x1 - x0)], [y0, y0 + u * (y1 - y0)])
        self.ray.set_visible(u > 0)
        self.end.set_visible(u >= 0.985)
        self.km.set_alpha(float(span(t, land + 0.25, land + 0.45)))
        self.km.set_visible(t > land + 0.25)


# ---------------------------------------------------------------- 3. streamgraph
class Stream(Scene):
    seconds = 3.7
    ground = "#f1f3f0"
    INK, QUIET = "#20262b", "#5f6a6e"
    ORDER = ["Emma", "Sophia", "Ashley", "Jennifer", "Linda", "Mary", "Lisa",
             "Jessica", "Emily", "Isabella", "Olivia"]  # fmt: skip
    PAINT = {
        "Mary": "#25354a", "Linda": "#c94f5d", "Lisa": "#e79a3c",
        "Jennifer": "#f0c24b", "Jessica": "#8a3a5f", "Ashley": "#1f6f6b",
        "Emily": "#86b6c9", "Emma": "#d9714a", "Isabella": "#4b7a4f",
        "Sophia": "#e3a8a0", "Olivia": "#b3b954",
    }  # fmt: skip
    DARK_TEXT = {"Lisa", "Jennifer", "Emily", "Sophia", "Olivia"}
    TIP = 16.0  # years over which a stream swells from nothing to its full width

    @staticmethod
    def through(v, per_year=28):
        """Monotone cubic through every yearly value: round edges, no smoothing."""
        d = np.diff(v)
        pair = d[:-1] * d[1:]
        m = np.zeros_like(v)
        np.divide(2 * pair, d[:-1] + d[1:], out=m[1:-1], where=pair > 0)
        t = np.arange((len(v) - 1) * per_year + 1) / per_year
        i = np.minimum(t.astype(int), len(v) - 2)
        t = t - i
        e = t * t * (3 - 2 * t)
        return v[i] + d[i] * e + m[i] * t * (1 - t) ** 2 - m[i + 1] * t * t * (1 - t)

    @staticmethod
    def calmed(a, years=3):
        n = int(4 * years * 28)
        g = np.exp(-0.5 * (np.arange(-n, n + 1) / (years * 28)) ** 2)
        return np.convolve(np.pad(a, n, mode="edge"), g / g.sum(), mode="valid")

    def build(self):
        df = pd.read_csv(DATA / "streamgraph.csv")
        df["rate"] = 1000 * df["girls"] / df["all_girls"]
        rate = df.pivot(index="year", columns="name", values="rate").fillna(0)
        rate = rate[self.ORDER]
        thick = np.array([self.through(rate[n].to_numpy()) for n in self.ORDER])
        self.year = np.linspace(rate.index[0], rate.index[-1], thick.shape[1])
        k = np.arange(len(self.ORDER))[:, None]
        base = -((len(self.ORDER) - 0.5 - k) * thick).sum(axis=0) / len(self.ORDER)
        self.edges = base + np.vstack([np.zeros_like(self.year), thick.cumsum(axis=0)])
        self.thick = thick

        x0, w, y0, h = 64, W - 128, 168, 740
        ax = self.ax = self.axes(x0, y0, w, h)
        ax.set(xlim=(self.year[0], self.year[-1]),
               ylim=(self.edges.min() - 1, self.edges.max() + 1))  # fmt: skip
        self.in_x = w / 100 / np.ptp(ax.get_xlim())
        self.in_y = h / 100 / np.ptp(ax.get_ylim())
        self.bands = [
            ax.add_patch(
                Polygon(
                    np.zeros((3, 2)),
                    fc=self.PAINT[n],
                    ec=self.ground,
                    lw=pt(1.8),
                    joinstyle="round",
                )
            )  # fmt: skip
            for n in self.ORDER
        ]
        self.words = []
        for i, name in enumerate(self.ORDER):
            if name == "Emma":
                self.pour(name, i, (1882.5, 1915))
            self.pour(name, i, (1990, 2023) if name == "Emma" else (1882.5, 2023))

        first = rate.idxmax(axis=1)
        strip = self.strip = self.axes(x0, 942, w, 46)
        strip.set(xlim=ax.get_xlim(), ylim=(0, 1))
        self.runs = []
        for _, years in first.groupby((first != first.shift()).cumsum()):
            lo, hi = np.clip([years.index[0] - 0.5, years.index[-1] + 0.5],
                             self.year[0], self.year[-1])  # fmt: skip
            bar = strip.add_patch(Rectangle((lo, 0), 0, 1, lw=0,
                                            fc=self.PAINT[years.iloc[0]]))  # fmt: skip
            self.runs.append((lo, hi, bar))
        self.ticks = []
        for y in range(1880, 2021, 20):
            x = x0 + w * (y - self.year[0]) / np.ptp(self.year)
            s = self.say(x, 1036, str(y), 40, color=self.QUIET,
                         ha="left" if y == 1880 else "center")  # fmt: skip
            self.ticks.append((y, s))
        self.title(62, 112, ["Only eleven girls’ names have ever been number one"], 80,
                   self.INK)  # fmt: skip

    def pour(self, name, i, years):
        """Bend a word so that it fills stream i and swells with it (see the atlas)."""
        prop = FontProperties(family=["Source Sans 3"], weight="bold")
        word = finely(TextPath((0, 0), name.upper(), size=100, prop=prop))
        (u0, v0), (u1, v1) = word.vertices.min(axis=0), word.vertices.max(axis=0)
        aspect = (u1 - u0) / (v1 - v0) * 1.05
        middle = (self.edges[i] + self.edges[i + 1]) / 2
        calm, axis = self.calmed(self.thick[i]), self.calmed(middle)
        room = 0.9 * self.thick[i] - 2 * np.abs(axis - middle)
        year = self.year
        lo, hi = np.searchsorted(year, years)
        best = (0, None)
        for fill in np.arange(0.3, 0.82, 0.02):
            height = np.maximum(fill * calm, 1e-3)
            run = np.cumsum(np.gradient(year) * self.in_x / (height * self.in_y))
            stop = np.searchsorted(run, run + aspect)
            for a in range(lo, hi, 8):
                b = stop[a]
                if b < hi and (height[a:b] <= room[a:b]).all():
                    best = max(best, (height[a:b].min(), (a, fill)))
        a, fill = best[1]
        run = np.cumsum(np.gradient(year) * self.in_x
                        / (np.maximum(fill * calm, 1e-3) * self.in_y))  # fmt: skip
        x = np.interp(run[a] + (word.vertices[:, 0] - u0) / (u1 - u0) * aspect, run,
                      year)  # fmt: skip
        v = (word.vertices[:, 1] - v0) / (v1 - v0) - 0.5
        y = np.interp(x, year, axis) + v * fill * np.interp(x, year, calm)
        ink = self.INK if name in self.DARK_TEXT else "white"
        patch = self.ax.add_patch(PathPatch(MplPath(np.c_[x, y], word.codes), fc=ink,
                                            lw=0))  # fmt: skip
        self.words.append((patch, x, y, word.codes))

    def update(self, t):
        front = 1880 + (144 + self.TIP) * float(glide(span(t, -0.38, 2.4)))

        def swell(x):
            return smooth((front - x) / self.TIP)

        g = swell(self.year)
        m = max(int(np.searchsorted(-g, 0)), 2)  # g falls to zero at the front
        x = self.year[:m]
        for i, band in enumerate(self.bands):
            lo, hi = self.edges[i, :m] * g[:m], self.edges[i + 1, :m] * g[:m]
            band.set_xy(np.r_[np.c_[x, hi], np.c_[x, lo][::-1]])
        for patch, x, y, codes in self.words:
            s = swell(x)
            patch.set_visible(bool(s.max() > 0.02))
            patch.set_path(MplPath(np.c_[x, y * s], codes))
        now = front - self.TIP * 0.5
        for lo, hi, bar in self.runs:
            bar.set_width(float(np.clip(now - lo, 0, hi - lo)))
        for y, s in self.ticks:
            s.set_alpha(float(span(now, y - 1, y + 3)) if y > 1880 else 1)


# ---------------------------------------------------------------- 4. UK coal
class Coal(Scene):
    seconds = 3.6
    ground = "#f3f6f7"
    INK, QUIET, WIND = "#1d272c", "#56666e", "#ffd21f"
    ORDER = ["coal", "oil", "gas", "nuclear", "biofuel", "hydro", "solar", "wind"]
    SLATE = LinearSegmentedColormap.from_list("s", ["#1d272d", "#51666f", "#aebdc4"])
    HOT = LinearSegmentedColormap.from_list(
        "h", ["#c4170f", "#ee6a35", "#f7a05e", "#fbc79a", "#fde3c8"]
    )
    A, B = 2012, 2024

    def build(self):
        df = self.df = pd.read_csv(DATA / "spotlight-stack.csv", index_col="year")
        layers = df[self.ORDER].fillna(0)
        self.tops = layers.cumsum(axis=1)
        self.years = df.index.to_numpy(float)
        self.lo = (self.tops - layers).to_numpy()
        self.hi = self.tops.to_numpy()
        self.share = 100 * df["coal"] / df["total"]
        self.x1, self.y1 = 1584, 1000  # the 2024 edge and the ground line, in px
        ax = self.ax = self.axes(0, 0, self.x1, self.y1)
        ax.set(xlim=(1985, self.B), ylim=(0, 610))
        self.sy = self.y1 / 610
        n = len(self.ORDER)
        self.cold = [ax.add_patch(Polygon(np.zeros((3, 2)), fc=self.SLATE(i / (n - 1)),
                     ec=self.ground, lw=pt(1)))
                     for i in range(n)]  # fmt: skip
        self.warm = [ax.add_patch(Polygon(np.zeros((3, 2)), lw=0,
                     fc=self.WIND if i == n - 1 else self.HOT(i / (n - 1))))
                     for i in range(n)]  # fmt: skip
        self.rims = [ax.plot([], [], color=self.INK, lw=pt(1.6))[0] for _ in range(n)]
        self.gap = ax.plot([self.A] * 2, [0, self.hi[self.at(self.A), -1]],
                           color=self.ground, lw=pt(9))[0]  # fmt: skip
        self.notes = []  # (year at which the front uncovers it, text)
        for name, yr, y in (("Coal", 1990, 80), ("Gas", 2004, None),
                            ("Nuclear", 1998.5, None)):  # fmt: skip
            j = self.ORDER.index(name.lower())
            if y is None:
                y = np.interp(yr, self.years, (self.lo[:, j] + self.hi[:, j]) / 2)
            self.notes.append((yr + 2.5, self.say(self.px(yr), self.py(y) + 18, name, 54,
                               color="white", ha="center")))  # fmt: skip
        j = self.ORDER.index("wind")
        y = (self.lo[self.at(2021), j] + self.hi[self.at(2021), j]) / 2
        self.notes.append((2022.4, self.say(self.px(2021.15), self.py(y) + 20, "Wind", 64,
                           color=self.INK, weight="bold", ha="center")))  # fmt: skip
        self.notes.append((2014.8, self.say(self.px(2012.35), self.py(32), "Coal", 64,
                           color="white", weight="bold")))  # fmt: skip
        self.edge = []
        for yr in (self.A, self.B):
            top = self.hi[self.at(yr), -1] + 10
            ln = self.page.plot([self.px(yr)] * 2, [self.y1, self.py(top)],
                                color=self.INK, lw=pt(2.6), ls=(0, (4, 3)))[0]  # fmt: skip
            self.edge.append(ln)
        red = self.HOT(0.0)
        self.hero = self.say(self.px(self.A) - 6, self.py(self.hi[self.at(self.A), -1])
                             - 34, f"{self.share[self.A]:.0f}%", 128, color=red,
                             weight="bold")  # fmt: skip
        self.fall = self.page.add_patch(PathPatch(MplPath(np.zeros((1, 2))), fc=red,
                                                  lw=0, snap=False))  # fmt: skip
        for yr in (1990, 2000, self.A, self.B):
            big = yr in (self.A, self.B)
            s = self.say(self.px(yr), 1052, str(yr), 44, ha="center",
                         color=self.INK if big else self.QUIET,
                         weight="bold" if big else "normal")  # fmt: skip
            self.notes.append((yr, s))
        self.title(68, 122, ["UK coal fell from 39% of electricity",
                             "to under 1% in twelve years"], 86, self.INK)  # fmt: skip

    def at(self, yr):
        return int(yr - self.years[0])

    def px(self, yr):
        return (yr - 1985) / (self.B - 1985) * self.x1

    def py(self, v):
        return self.y1 - v * self.sy

    def cut(self, a, b):
        """Year grid from a to b with the moving edge b interpolated on the lines."""
        inner = self.years[(self.years > a) & (self.years < b)]
        x = np.r_[a, inner, b]
        col = range(len(self.ORDER))
        lo = np.array([np.interp(x, self.years, self.lo[:, j]) for j in col])
        hi = np.array([np.interp(x, self.years, self.hi[:, j]) for j in col])
        return x, lo, hi

    @staticmethod
    @lru_cache(64)
    def digits(text, px):
        prop = FontProperties(family=["Source Sans 3"], weight="bold")
        return TextPath((0, 0), text, size=px, prop=prop)

    def update(self, t):
        # Twenty-seven quiet years pass quickly; the twelve that matter take as long.
        now = 1985 + 5 + 22 * float(span(t, 0, 0.95)) ** 1.0
        if t > 0.95:
            now = self.A + (self.B - self.A) * float(glide(span(t, 0.95, 2.45), 0.1))
        x, lo, hi = self.cut(1985, min(now, self.A) + 1e-6)
        for j, p in enumerate(self.cold):
            p.set_xy(np.r_[np.c_[x, hi[j]], np.c_[x, lo[j]][::-1]])
        hot = now > self.A + 1e-6
        if hot:
            x, lo, hi = self.cut(self.A, now)
        for j, p in enumerate(self.warm):
            p.set_visible(hot), self.rims[j].set_visible(hot)
            if hot:
                p.set_xy(np.r_[np.c_[x, hi[j]], np.c_[x, lo[j]][::-1]])
                self.rims[j].set_data(x, hi[j])
        self.gap.set_visible(hot)
        for yr, s in self.notes:
            s.set_alpha(float(span(now, yr - 0.5, yr + 1.2)) if yr < self.B
                        else float(span(now, self.B - 0.6, self.B)))  # fmt: skip
        self.edge[0].set_visible(hot)
        self.edge[1].set_visible(now >= self.B - 0.02)
        self.hero.set_alpha(float(span(t, 0.93, 1.05)))
        # The second number rides the coal layer: its share in the year just reached.
        a = float(span(now, self.A + 0.15, self.A + 0.6))
        self.fall.set_visible(a > 0)
        if a > 0:
            v = self.share[int(now + 1e-6)]
            word = self.digits(f"{v:.0f}%" if v >= 1 else f"{v:.1f}%", 128)
            coal = np.interp(now, self.years, self.hi[:, 0])
            x, y = self.px(now) + 22, min(self.py(coal) + 44, self.y1)
            self.fall.set_path(MplPath(word.vertices * [1, -1] + [x, y], word.codes))
            self.fall.set_alpha(a)


# ---------------------------------------------------------------- 5. climate stripes
class Climate(Scene):
    seconds = 3.3
    ground = "#f3f5f6"
    INK, QUIET = "#16222e", "#5b6873"
    FIRST, FLOOR, CEILING = 2015, -0.80, 2.02
    ANCHORS = [(-0.50, "#173f66"), (-0.25, "#4c86b4"), (-0.02, "#b3d0e2"),
               (0.05, "#e2dcd8"), (0.14, "#f3cbb2"), (0.45, "#e48a62"),
               (0.80, "#c63d2f"), (1.05, "#93152a"), (1.35, "#4f0720")]  # fmt: skip

    def build(self):
        self.norm = Normalize(self.ANCHORS[0][0], self.ANCHORS[-1][0], clip=True)
        self.cmap = LinearSegmentedColormap.from_list(
            "warming", [(float(self.norm(v)), c) for v, c in self.ANCHORS]
        )
        df = pd.read_csv(DATA / "climate-poster.csv")
        year = df.groupby("year")["anomaly_c"].agg(["mean", "size"])
        full = year[year["size"] == 12]["mean"]
        recent, earlier = full[full.index >= self.FIRST], full[full.index < self.FIRST]
        assert recent.min() > earlier.max(), "the title is no longer true"
        self.level = recent.min()
        self.x, self.top = year.index.to_numpy(float), year["mean"].to_numpy()
        self.whole = (year["size"] == 12).to_numpy()
        ax = self.ax = self.axes(0, 0, W, H)
        ax.set(xlim=(self.x[0] - 0.5, self.x[-1] + 0.5),
               ylim=(self.FLOOR - 0.24, self.CEILING))  # fmt: skip
        self.bars = ax.add_collection(PolyCollection([], lw=0))
        mx, my = df["year"].to_numpy(float), df["anomaly_c"].to_numpy()
        i = (mx - self.x[0]).astype(int)
        keep = my > self.top[i]
        self.mi, my, mx = i[keep], my[keep], mx[keep]
        self.months = ax.add_collection(LineCollection(
            np.stack([np.c_[mx - 0.42, my], np.c_[mx + 0.42, my]], axis=1),
            linewidths=pt(2.6)))  # fmt: skip
        self.tone = self.cmap(self.norm(my))
        self.zero = ax.axhline(0, color="white", lw=pt(2.4))
        (self.rule,) = ax.plot([], [], color=self.INK, lw=pt(3))
        self.left = 74
        self.x_left = np.interp(self.left, [0, W], ax.get_xlim())
        y = np.interp(self.level, ax.get_ylim(), [H, 0])
        self.note = self.say(self.left, y + 56, f"+{self.level:.2f} °C, the coolest year "
                             f"since {self.FIRST}", 46, color=self.INK)  # fmt: skip
        for yr in range(1900, 2021, 20):
            ax.text(yr, self.FLOOR - 0.045, yr, ha="center", va="top", size=pt(42),
                    color=self.INK)  # fmt: skip
        self.title(self.left - 4, 128, [f"Every year since {self.FIRST}",
                   "has been warmer than", "every year before it"], 102, self.INK,
                   lead=1.06)  # fmt: skip

    def update(self, t):
        n = len(self.x)
        begin = -0.30 + 1.75 * np.linspace(0, 1, n)  # one year after another
        p = out(span(t, begin, begin + 0.55), 3)
        h = self.FLOOR + p * (self.top - self.FLOOR)
        lap = 0.52  # a touch of overlap, so that no hairline shows between stripes
        x0, x1 = self.x - 0.5, self.x + lap
        verts = np.stack([np.c_[x0, np.full(n, self.FLOOR)], np.c_[x0, h],
                          np.c_[x1, h], np.c_[x1, np.full(n, self.FLOOR)]],
                         axis=1)  # fmt: skip
        self.bars.set_verts(verts)
        rgba = self.cmap(self.norm(h))  # a stripe takes the colour of its height
        rgba[~self.whole, 3] = 0.45
        self.bars.set_facecolor(rgba)
        tone = self.tone.copy()
        tone[:, 3] = span(p[self.mi], 0.90, 0.995)
        self.months.set_color(tone)
        self.zero.set_xdata([0, float(span(t, 0.1, 1.9))])
        u = float(smooth(span(t, 1.75, 2.3)))
        self.rule.set_visible(u > 0)
        x = [self.x_left, self.x_left + u * (self.FIRST - 0.5 - self.x_left)]
        self.rule.set_data(x, [self.level] * 2)
        self.note.set_alpha(float(span(t, 1.8, 2.05)))


# ---------------------------------------------------------------- 6. earthquakes
GLOBE_R, GLOBE_Y = 426, 610  # shared by the globes and, after the cut, by the sky
GLOBE_LEFT, GLOBE_RIGHT = 490, 1430


class Quakes(Scene):
    seconds = 3.6
    ground = "white"
    INK, QUIET = "#1F2A33", "#5B6872"
    SEA, LAND, GRID = "#EAF0F3", "#CFD8DC", "#FFFFFF"
    DEPTH = LinearSegmentedColormap.from_list(
        "depth", ["#F0803C", "#D8433F", "#93226B", "#40196B", "#0B1033"]
    )
    EDGE = np.sqrt(2)
    CENTRE = (116, 16)
    START, LAST = 0.0, 2.35  # seconds of film for the ten years
    # The great quakes that get a name, with the label's offset in pixels.
    GREAT = {"Tehuantepec": (-88, 84), "Peru": (128, -34), "South Sandwich": (-40, -84),
             "Fiji": (-172, 26), "Kermadec": (-150, 84), "Alaska": (-120, -78),
             "Kamchatka": (-170, 20)}  # fmt: skip

    def project(self, lon, lat, centre):
        lon, lat = np.radians(np.asarray(lon) - centre[0]), np.radians(lat)
        lat0 = np.radians(centre[1])
        cos_c = np.sin(lat0) * np.sin(lat) + np.cos(lat0) * np.cos(lat) * np.cos(lon)
        k = np.sqrt(2 / np.maximum(1 + cos_c, 1e-9))
        x = k * np.cos(lat) * np.sin(lon)
        y = k * (np.cos(lat0) * np.sin(lat)
                 - np.sin(lat0) * np.cos(lat) * np.cos(lon))  # fmt: skip
        return x, y, cos_c >= 0

    def land_path(self, rings, centre):
        verts = []
        for ring in rings:
            x, y, visible = self.project(ring[:, 0], ring[:, 1], centre)
            if not visible.any():
                continue
            verts += [np.c_[x, y]]
            far = (centre[0] + 360) % 360 - 180, -centre[1]
            if MplPath(ring).contains_point(far):
                t = np.linspace(0, 2 * np.pi, 200)
                area = np.sum(x[:-1] * y[1:] - x[1:] * y[:-1])
                verts += [3 * np.c_[np.cos(t), -np.sign(area) * np.sin(t)]]
        codes = [np.r_[1, np.full(len(v) - 1, 2)] for v in verts]
        return MplPath(np.concatenate(verts), np.concatenate(codes).astype(np.uint8))

    def build(self):
        q = pd.read_csv(DATA / "quake-globe.csv")
        day = pd.to_datetime(q["date"])
        first, last = pd.Timestamp("2016-01-01"), pd.Timestamp("2026-01-01")
        # Several quakes share a date; keep the catalogue's order within the day.
        part = q.groupby("date").cumcount() / q.groupby("date")["mag"].transform("size")
        when = ((day - first).dt.days + part) / (last - first).days
        q["at"] = self.START + (self.LAST - self.START) * when - 0.12
        q = q.sort_values("depth_km")
        land = pd.read_csv(DATA / "quake-globe-land.csv")
        rings = [g[["lon", "lat"]].to_numpy() for _, g in land.groupby("ring")]
        norm = PowerNorm(0.6, vmin=0, vmax=700)
        lim = 1.5
        side = lim * GLOBE_R / self.EDGE
        self.dots, self.names = [], []
        centres = [(GLOBE_LEFT, (self.CENTRE[0] - 180, -self.CENTRE[1])),
                   (GLOBE_RIGHT, self.CENTRE)]  # fmt: skip
        for cx, centre in centres:
            ax = self.axes(cx - side, GLOBE_Y - side, 2 * side, 2 * side)
            ax.set(xlim=(-lim, lim), ylim=(-lim, lim))
            rim = ax.add_patch(Circle((0, 0), self.EDGE, fc=self.SEA, ec="none",
                                      zorder=0))  # fmt: skip
            shape = ax.add_patch(PathPatch(self.land_path(rings, centre), fc=self.LAND,
                                           ec="none", zorder=1))  # fmt: skip
            shape.set_clip_path(rim)
            ax.add_patch(Circle((0, 0), self.EDGE, fc="none", ec=self.INK, lw=pt(2.2),
                                zorder=5))  # fmt: skip
            line = np.linspace(-180, 180, 721)
            grid = [(line, np.full(721, lat)) for lat in range(-60, 90, 30)]
            grid += [(np.full(721, lon), line / 2) for lon in range(-180, 180, 30)]
            for lon, lat in grid:
                x, y, on = self.project(lon, lat, centre)
                ax.plot(np.where(on, x, np.nan), y, color=self.GRID, lw=pt(1.3),
                        zorder=2)  # fmt: skip
            x, y, on = self.project(q["lon"], q["lat"], centre)
            here = q[on].assign(x=x[on], y=y[on])
            size = 7.0 * 3.6 ** (here["mag"].to_numpy() - 5)
            dots = ax.scatter(here["x"], here["y"], s=size, c=here["depth_km"],
                              cmap=self.DEPTH, norm=norm, lw=0, alpha=0.72,
                              zorder=3)  # fmt: skip
            big = here[here["mag"] >= 7]
            waves = ax.scatter(big["x"], big["y"], s=1, fc="none", ec=self.INK, lw=1,
                               zorder=4)  # fmt: skip
            self.dots.append((dots, waves, here["at"].to_numpy(), size,
                              big["at"].to_numpy(), big["mag"].to_numpy()))  # fmt: skip
            for r in here[here["mag"] >= 8].itertuples():
                name = next(n for n in self.GREAT if n in r.place)
                px = cx + r.x * GLOBE_R / self.EDGE
                py = GLOBE_Y - r.y * GLOBE_R / self.EDGE
                dx, dy = self.GREAT[name]
                ring = ax.scatter(r.x, r.y, s=7.0 * 3.6 ** (r.mag - 5), fc="none",
                                  ec=self.INK, lw=pt(2.4), zorder=6)  # fmt: skip
                halo = [withStroke(linewidth=pt(8), foreground=self.SEA)]
                s = self.page.annotate(f"{name} {r.date[:4]}", (px, py),
                    (px + dx, py + dy), ha="center", va="center", size=pt(33),
                    weight="semibold", color=self.INK, path_effects=halo,
                    arrowprops=dict(arrowstyle="-", color=self.INK, lw=pt(2.2),
                                    shrinkA=0, shrinkB=4))  # fmt: skip
                self.names.append((r.at, s, ring))
        self.title(62, 116, ["Earthquakes draw the map of the plates"], 94, self.INK)

    def update(self, t):
        for dots, waves, at, size, big_at, mag in self.dots:
            age = t - at
            hit = 1 + 5.0 * np.exp(-np.maximum(age, 0) / 0.10)  # a flash, then the dot
            dots.set_sizes(np.where(age >= 0, size * hit, 0))
            age = t - big_at
            on = (age >= 0) & (age < 0.75)
            grow = out(age / 0.75, 2.5)
            waves.set_sizes(np.where(on, (14 + 46 * (mag - 6.2) * grow) ** 2, 0))
            edge = np.tile([*to_rgb(self.INK), 1.0], (len(mag), 1))
            edge[:, 3] = np.where(on, 0.75 * (1 - span(age, 0.1, 0.75)), 0)
            waves.set_edgecolors(edge)
        for at, s, ring in self.names:
            a = float(span(t, at + 0.02, at + 0.2))
            s.set_visible(a > 0), ring.set_visible(a > 0)
            s.set_alpha(a), s.arrow_patch.set_alpha(a)


# ---------------------------------------------------------------- 7. winter sky, card
class Sky(Scene):
    seconds = 4.0 + 2.9
    ground = "#101A2B"
    CARD = 4.0  # seconds: the film stops looking at the chart and into the sky
    PAGE, SKY, HAZE = "#101A2B", "#0A1220", "#8FA6C4"
    DUSK = "#35557f"
    MARK = np.array([[71.7, 347.6], [141.0, 176.7], [239.3, 299.9], [330.2, 238.1],
                     [440.3, 347.6]])  # fmt: skip
    WHITE, SOFT, DIM, MOON = "#F3F1EA", "#A9B7C9", "#6E8098", "#F7E7B4"
    STAR = LinearSegmentedColormap.from_list(
        "bv", ["#A9C4FF", "#D6E3FF", "#FFFFFF", "#FFF0CF", "#FFD39A", "#FFB375"]
    )
    WHEN = pd.Timestamp("2026-12-22 05:00")  # 10 pm on 21 December in Vancouver
    LAT, LON = 49.28, -123.12
    HEXAGON = ["Sirius", "Procyon", "Pollux", "Capella", "Aldebaran", "Rigel"]
    SETTLE = 2.15  # seconds: the clock reaches 10 pm

    def precess(self, ra, dec):
        t = (self.WHEN - pd.Timestamp("2000-01-01 12:00")).total_seconds()
        t /= 86400 * 36525
        zeta, z, th = np.radians(np.array([0.6406161, 0.6406161, 0.5567530]) * t)
        a, d = np.radians(ra) + zeta, np.radians(dec)
        x = np.cos(th) * np.cos(d) * np.cos(a) - np.sin(th) * np.sin(d)
        y = np.cos(d) * np.sin(a)
        w = np.sin(th) * np.cos(d) * np.cos(a) + np.cos(th) * np.sin(d)
        return np.degrees(np.arctan2(y, x) + z), np.degrees(np.arcsin(w))

    def sidereal(self, hours):
        """Local sidereal angle, `hours` after 10 pm (negative: before)."""
        days = (self.WHEN - pd.Timestamp("2000-01-01 12:00")).total_seconds() / 86400
        days += hours / 24
        return (280.46061837 + 360.98564736629 * days + self.LON) % 360

    def look(self, ra, dec, hours):
        """Chart x, y (radius 1 at the horizon, east on the left) and altitude."""
        h, d = np.radians(self.sidereal(hours) - ra), np.radians(dec)
        p = np.radians(self.LAT)
        up = np.sin(p) * np.sin(d) + np.cos(p) * np.cos(d) * np.cos(h)
        north = np.cos(p) * np.sin(d) - np.sin(p) * np.cos(d) * np.cos(h)
        east = -np.cos(d) * np.sin(h)
        k = 1 / (1 + np.maximum(up, -0.98))
        return -east * k, north * k, np.degrees(np.arcsin(up))

    def build(self):
        s = pd.read_csv(DATA / "winter-sky.csv", keep_default_na=False, na_values=[""])
        s["ra"], s["dec"] = self.precess(s["ra"].to_numpy(), s["dec"].to_numpy())
        s = s.sort_values("mag", ascending=False)
        lines = pd.read_csv(DATA / "winter-sky-lines.csv")
        lines["ra"], lines["dec"] = self.precess(lines["ra"].to_numpy(),
                                                 lines["dec"].to_numpy())  # fmt: skip
        self.s, self.mag = s, s["mag"].to_numpy()
        self.ra, self.dec = s["ra"].to_numpy(), s["dec"].to_numpy()
        self.tint = self.STAR((s["bv"].fillna(0.3).to_numpy() + 0.25) / 1.95)
        self.size = 1.15 * 1.95 ** (5.5 - self.mag)
        self.bright = self.mag < 2.2

        level = np.load(DATA / "winter-sky-milkyway.npz")["level"].astype(float)
        self.level = gaussian_filter(level, 2.8, mode=("nearest", "wrap"))

        ax = self.ax = self.axes(0, 0, W, H, zorder=1)
        ax.set(xlim=(0, W), ylim=(H, 0))
        self.disc = ax.add_patch(Circle((GLOBE_RIGHT, GLOBE_Y), GLOBE_R, fc=self.SKY,
                                        ec="none", zorder=0))  # fmt: skip
        self.band = ax.imshow(np.zeros((4, 4, 4)), extent=(0, 1, 1, 0), zorder=1,
                              interpolation="bilinear", aspect="auto")  # fmt: skip
        ax.set(xlim=(0, W), ylim=(H, 0))
        self.band.set_clip_path(self.disc)

        parts = lines[lines["kind"] == "line"]
        self.web_part = [(g["ra"].to_numpy(), g["dec"].to_numpy())
                         for _, g in parts.groupby("part")]  # fmt: skip
        self.web = ax.add_collection(LineCollection([], colors="#4f6a8c", lw=pt(2),
                                                    zorder=2))  # fmt: skip
        self.web.set_clip_path(self.disc)
        self.trails = ax.add_collection(LineCollection([], zorder=3,
                                                       capstyle="butt"))  # fmt: skip
        self.trails.set_clip_path(self.disc)
        (self.hexa,) = ax.plot([], [], color=self.MOON, lw=pt(4.6), zorder=3,
                               ls=(0, (0.1, 2.2)), dash_capstyle="round")  # fmt: skip
        b = self.bright
        self.glow = [
            (
                ax.scatter(
                    np.zeros(b.sum()),
                    np.zeros(b.sum()),
                    s=self.size[b] * grow,
                    lw=0,
                    zorder=4,
                ),
                a,
            )  # fmt: skip
            for grow, a in ((11, 0.06), (5, 0.10), (2.4, 0.20))
        ]
        self.dots = ax.scatter(np.zeros(len(s)), np.zeros(len(s)), s=self.size, lw=0,
                               zorder=5)  # fmt: skip
        self.rim = ax.add_patch(Circle((GLOBE_RIGHT, GLOBE_Y), GLOBE_R, fc="none",
                                       ec=self.SOFT, lw=pt(2.4), zorder=9))  # fmt: skip

        def spot(ra, dec):
            x, y, _ = self.look(ra, dec, 0)
            return GLOBE_RIGHT + GLOBE_R * x, GLOBE_Y - GLOBE_R * y

        named = s.set_index("name")
        halo = [withStroke(linewidth=pt(7), foreground=self.SKY)]
        self.tags = []
        for name, (dx, dy, ha) in {
            "Sirius": (20, 34, "left"), "Capella": (18, -14, "left"),
            "Rigel": (18, 22, "left"), "Procyon": (16, 32, "left"),
            "Betelgeuse": (-16, 12, "right"), "Aldebaran": (12, 38, "left"),
            "Pollux": (-18, 0, "right"),
        }.items():  # fmt: skip
            x, y = spot(*named.loc[name, ["ra", "dec"]])
            self.tags.append(self.say(x + dx, y + dy, name, 32, ha=ha, color=self.WHITE,
                                      path_effects=halo))  # fmt: skip
        self.ring = np.array([spot(*named.loc[n, ["ra", "dec"]])
                              for n in [*self.HEXAGON, self.HEXAGON[0]]])  # fmt: skip
        moon = lines.set_index("name").loc["Moon"]
        x, y = spot(moon["ra"], moon["dec"])
        self.moon = [
            ax.scatter(x, y, s=1500, c=self.MOON, lw=0, zorder=7),
            ax.scatter(x, y, s=480, c=self.MOON, lw=0, zorder=8),
            self.say(x + 28, y + 10, "Moon", 32, color=self.MOON, style="italic",
                     family="Source Serif 4", path_effects=halo),
        ]  # fmt: skip
        self.compass = [
            self.say(GLOBE_RIGHT + dx, GLOBE_Y + dy, word, 32, ha="center", va="center",
                     rotation=rot, color=self.WHITE, weight="semibold")
            for word, dx, dy, rot in (
                ("NORTH", 0, -GLOBE_R - 24, 0), ("SOUTH", 0, GLOBE_R + 22, 0),
                ("EAST", -GLOBE_R - 26, 0, 90), ("WEST", GLOBE_R + 26, 0, -90))
        ]  # fmt: skip
        self.head = self.title(70, 440, ["Seven of the 20", "brightest stars",
                               "share a tenth", "of the sky"], 112, self.WHITE,
                               lead=1.14)  # fmt: skip
        self.card = [
            self.say(W / 2, 664, "matplotlib", 330, ha="center", color="white",
                     **DISPLAY),
            self.say(W / 2, 856, "a skill for coding agents", 86, ha="center",
                     color=self.WHITE),
            self.say(W / 2, 985, "github.com/tvhahn/matplotlib-skill", 48, ha="center",
                     color=self.SOFT),
        ]  # fmt: skip

        # The skill's mark: the five stars of Cassiopeia as a letter M and a line chart.
        m = self.MARK * 1.12 + [W / 2 - 256 * 1.12, -36]
        self.mark = m
        (self.mark_line,) = ax.plot([], [], color="#8FA9CF", lw=pt(15), zorder=10,
                                    solid_capstyle="round",
                                    solid_joinstyle="round")  # fmt: skip
        k = np.arange(8) * np.pi / 4 - np.pi / 2
        q = np.c_[np.cos(k), np.sin(k)] * np.where(np.arange(8) % 2, 0.27, 1)[:, None]
        self.spark = MplPath(np.r_[q, q[:1]], [1] + [3] * 8)
        self.mark_dots = [
            ax.add_patch(PathPatch(self.spark, fc="#FFC96B", lw=0, zorder=11)) if i == 1
            else ax.add_patch(Circle(p, 0, fc="#F6F4EE", lw=0, zorder=11))
            for i, p in enumerate(m)
        ]  # fmt: skip

    def clock(self, t):
        """Hours from 10 pm. 5 pm at the cut; still while the chart is read."""
        hours = -5 * (1 - float(glide(span(t, -0.1, self.SETTLE), 0.05, 0.6)))
        return hours + 0.9 * max(t - self.CARD, 0) ** 1.6 / 2.9**0.6 * 0.35

    def milky(self, hours, cx, cy, r):
        """For a grid of the visible sky, ask the map which RA and Dec it looks at."""
        x0, x1 = max(cx - r, 0), min(cx + r, W)
        y0, y1 = max(cy - r, 0), min(cy + r, H)
        gx, gy = np.meshgrid(np.linspace(x0, x1, 700), np.linspace(y0, y1, 560))
        gx, gy = (gx - cx) / r, -(gy - cy) / r
        r2 = gx**2 + gy**2
        sin_alt, cos_alt = (1 - r2) / (1 + r2), 2 * np.sqrt(r2) / (1 + r2)
        az, p = np.arctan2(-gx, gy), np.radians(self.LAT)
        sin_d = np.sin(p) * sin_alt + np.cos(p) * cos_alt * np.cos(az)
        ha = np.arctan2(-np.sin(az) * cos_alt,
                        np.cos(p) * sin_alt - np.sin(p) * cos_alt * np.cos(az))  # fmt: skip
        ra = (self.sidereal(hours) - np.degrees(ha) - 0.35) % 360
        dec = np.degrees(np.arcsin(np.clip(sin_d, -1, 1)))
        glow = map_coordinates(self.level, [(dec + 90) * 2 - 0.5, ra * 2 - 0.5], order=1,
                               mode="grid-wrap")  # fmt: skip
        a = np.clip(glow * 0.17, 0, 0.6)
        a *= np.clip(np.degrees(np.arcsin(np.clip(sin_alt, -1, 1))) / 9, 0, 1)
        rgba = np.zeros((*glow.shape, 4))
        rgba[..., :3], rgba[..., 3] = to_rgb(self.HAZE), a
        return rgba, (x0, x1, y1, y0)

    def update(self, t):
        hours = self.clock(t)
        speed = abs(self.clock(t) - self.clock(t - 1 / FPS))  # hours per frame
        # The closing move: from the chart on the page into the sky itself.
        z = float(smooth(span(t, self.CARD - 0.15, self.CARD + 1.15)))
        cx = GLOBE_RIGHT + z * (W / 2 - GLOBE_RIGHT)
        cy = GLOBE_Y + z * (H / 2 - GLOBE_Y)
        r = GLOBE_R * (1250 / GLOBE_R) ** z
        gone = 1 - float(span(t, self.CARD - 0.15, self.CARD + 0.2))
        dim = 1 - 0.45 * float(span(t, self.CARD + 0.4, self.CARD + 1.1))

        dark = float(smooth(span(t, -0.2, 1.7)))
        colour = np.array(to_rgb(self.DUSK)) * (1 - dark)
        colour += np.array(to_rgb(self.SKY)) * dark
        for c in (self.disc, self.rim):
            c.set_center((cx, cy)), c.set_radius(r)
        self.disc.set_facecolor(colour)
        for art in (self.band, self.web, self.trails):
            art.set_clip_path(self.disc)  # the clip does not follow the circle
        self.rim.set_alpha(1 - z)

        rgba, extent = self.milky(hours, cx, cy, r)
        rgba[..., 3] *= smooth(span(t, 0.9, 2.1)) * dim**1.6
        self.band.set_data(rgba), self.band.set_extent(extent)
        self.ax.set(xlim=(0, W), ylim=(H, 0))

        x, y, alt = self.look(self.ra, self.dec, hours)
        x, y = cx + r * x, cy - r * y
        limit = 0.6 + 6.6 * float(span(t, -0.1, 1.75))  # the brightest come out first
        a = span(limit - self.mag, 0, 0.8) * (alt > 0) * dim
        rgba = self.tint.copy()
        rgba[:, 3] = a
        self.dots.set_offsets(np.c_[x, y]), self.dots.set_facecolors(rgba)
        b = self.bright
        for art, k in self.glow:
            rgba = self.tint[b].copy()
            rgba[:, 3] = k * a[b]
            art.set_offsets(np.c_[x[b], y[b]]), art.set_facecolors(rgba)

        # Trails: where each star was in the last moments, as a long exposure has it.
        self.trails.set_visible(speed > 1e-3)
        if speed > 1e-3:
            keep = (self.mag < 4.6) & (alt > -4)
            steps = np.linspace(0, 9 * speed, 7)
            path = [self.look(self.ra[keep], self.dec[keep], hours - s) for s in steps]
            path = np.array([np.c_[cx + r * p[0], cy - r * p[1]] for p in path])
            seg = np.stack([path[:-1], path[1:]], axis=2)  # step, star, end, xy
            rgba = np.tile(self.tint[keep], (len(steps) - 1, 1, 1))
            fade = np.linspace(0.62, 0.04, len(steps) - 1)[:, None]
            rgba[..., 3] = fade * np.clip(a[keep], 0, 1)
            width = np.sqrt(self.size[keep]) * 0.62
            self.trails.set_segments(seg.reshape(-1, 2, 2))
            self.trails.set_color(rgba.reshape(-1, 4))
            self.trails.set_linewidth(np.tile(width, len(steps) - 1))

        u = float(smooth(span(t, 1.75, 2.45)))
        self.web.set_visible(u > 0 and gone > 0)
        if u > 0 and gone > 0:
            seg = []
            for ra, dec in self.web_part:
                px, py, al = self.look(ra, dec, hours)
                ok = al > -30
                for i in range(len(ra) - 1):
                    if ok[i] and ok[i + 1]:
                        p = np.array([[px[i], py[i]], [px[i + 1], py[i + 1]]])
                        p[1] = p[0] + u * (p[1] - p[0])
                        seg.append(np.c_[cx + r * p[:, 0], cy - r * p[:, 1]])
            self.web.set_segments(seg), self.web.set_alpha(gone)

        u = float(smooth(span(t, 2.15, 2.95)))
        leg = np.r_[0, np.cumsum(np.hypot(*np.diff(self.ring, axis=0).T))]
        s = np.linspace(0, u * leg[-1], 200)
        s = np.sort(np.r_[s, leg[leg < u * leg[-1]]])
        self.hexa.set_data(np.interp(s, leg, self.ring[:, 0]),
                           np.interp(s, leg, self.ring[:, 1]))  # fmt: skip
        self.hexa.set_visible(0 < u and gone > 0), self.hexa.set_alpha(gone)

        a = float(span(t, 2.2, 2.6)) * gone
        for s in self.tags:
            s.set_alpha(a), s.set_visible(a > 0)
        for s, k in zip(self.moon, (0.13, 1, 1)):
            s.set_alpha(a * k), s.set_visible(a > 0)
        for s in (*self.compass, *self.head):
            s.set_alpha(gone), s.set_visible(gone > 0)
        for s, t0 in zip(self.card, (0.45, 0.70, 0.90)):
            a = float(smooth(span(t, self.CARD + t0, self.CARD + t0 + 0.45)))
            s.set_alpha(a), s.set_visible(a > 0)

        # The mark draws itself: the line runs from star to star and lights each one.
        t0 = self.CARD + 0.35
        leg = np.r_[0, np.cumsum(np.hypot(*np.diff(self.mark, axis=0).T))]
        u = float(smooth(span(t, t0, t0 + 1.0))) * leg[-1]
        at = np.r_[leg[leg < u], u]
        self.mark_line.set_visible(u > 0)
        self.mark_line.set_data(np.interp(at, leg, self.mark[:, 0]),
                                np.interp(at, leg, self.mark[:, 1]))  # fmt: skip
        for i, (p, art) in enumerate(zip(self.mark, self.mark_dots)):
            grow = float(
                smooth(span(u - leg[i], -1 if i == 0 else -70, 40 if i == 0 else 0))
            )
            grow *= t > t0
            art.set_visible(grow > 0)
            if i == 1:
                art.set_path(MplPath(self.spark.vertices * 66 * grow + p,
                                     self.spark.codes))  # fmt: skip
            else:
                art.set_radius(grow * (23 if i in (0, 2) else 20.6))


# ---------------------------------------------------------------- the film
SCENES = [Relief, Pulsar, Stream, Coal, Climate, Quakes, Sky]
BY_NAME = {c.__name__.lower(): c for c in SCENES}


@lru_cache(1)
def scene(name):
    plt.close("all")
    return BY_NAME[name]()


def count(cls):
    return round(cls.seconds * FPS)


def draw(job):
    name, frames, ss, folder, half = job
    sc = scene(name)
    for i, target in frames:
        a = sc.frame(i / FPS, ss)
        im = Image.fromarray(a)
        if half:
            im = im.resize((W // 2, H // 2), Image.BOX)
        im.save(Path(folder) / target, compress_level=1)
    return len(frames)


def run(jobs, workers):
    os.nice(10)
    with get_context("spawn").Pool(workers, maxtasksperchild=None) as pool:
        for _ in pool.imap_unordered(draw, jobs):
            pass


def film_jobs(names, ss, folder, half, chunk=10):
    jobs, at = [], 0
    for cls in SCENES:
        name, n = cls.__name__.lower(), count(cls)
        if name in names:
            fr = [(i, f"{at + i:05d}.png") for i in range(n)]
            jobs += [(name, fr[i : i + chunk], ss, folder, half)
                     for i in range(0, n, chunk)]  # fmt: skip
        at += n
    return jobs


def timeline():
    at = 0
    for cls in SCENES:
        yield cls.__name__.lower(), at, count(cls)
        at += count(cls)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["stills", "render", "strip", "times"])
    ap.add_argument("args", nargs="*")
    ap.add_argument("--half", action="store_true")
    ap.add_argument("--workers", type=int, default=14)
    ap.add_argument("--only", default="")
    o = ap.parse_args()
    names = o.only.split(",") if o.only else list(BY_NAME)

    if o.what == "times":
        for name, a, n in timeline():
            print(f"{a / FPS:6.2f}  {name}  {n / FPS:.2f} s")
        return
    if o.what == "stills":
        folder = OUT / "work" / "stills"
        folder.mkdir(parents=True, exist_ok=True)
        jobs = []
        for name in names:
            n = count(BY_NAME[name])
            at = [0, 12, n * 2 // 5, n - 1]
            if name == "sky":
                cut = round(Sky.CARD * FPS)
                at = [0, 15, 40, cut - 6, cut + 14, n - 1]
            jobs.append((name, [(i, f"{name}-{j}.png") for j, i in enumerate(at)], SS,
                         str(folder), False))  # fmt: skip
        run(jobs, min(o.workers, len(jobs)))
        return
    if o.what == "strip":
        name, a, b, step = o.args[0], *map(int, o.args[1:3]), int((o.args + ["1"])[3])
        sc = scene(name)
        ims = [Image.fromarray(sc.frame(i / FPS, 1)).resize((640, 360), Image.BOX)
               for i in range(a, b, step)]  # fmt: skip
        cols = 4
        sheet = Image.new("RGB", (cols * 646, -(-len(ims) // cols) * 366), "#888")
        for i, im in enumerate(ims):
            sheet.paste(im, (i % cols * 646, i // cols * 366))
        sheet.save(OUT / "work" / f"strip-{name}.png")
        return

    folder = FRAMES.with_name("half" if o.half else "frames")
    folder.mkdir(parents=True, exist_ok=True)
    if not o.only:
        for f in folder.glob("*.png"):
            f.unlink()
    run(film_jobs(names, 1 if o.half else SS, str(folder), o.half), o.workers)
    target = OUT / ("work/half.mp4" if o.half else "film.mp4")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i",
         str(folder / "%05d.png"), "-vf",
         "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264",
         "-preset", "slow", "-crf", "17", "-tune", "animation", "-profile:v", "high",
         "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
         "-movflags", "+faststart", str(target)],
        check=True,
    )  # fmt: skip
    print(target, target.stat().st_size)


if __name__ == "__main__":
    sys.exit(main())
