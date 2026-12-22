# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "scipy"]
# ///
"""Domain colouring: the first ten nontrivial zeros of zeta sit on one line.

Use when: a complex function, or any field of directions with a size, is the subject,
    and its zeros, poles or whirls are what the reader should find.
Avoid when: exact values matter (plot |f| along a line), or the field has no zeros,
    poles or symmetry worth showing.
Technique: colour each pixel by the angle of f(z) with a home-made cyclic map whose
    lightness tells + from - in greyscale; shade by the fractional part of log2|f| for
    contour lines at no extra cost; draw on a full-bleed axes and set the words in the
    calm part of the image.
Adapt: replace zeta() with your function, then move WINDOW until the calm part is where
    the title goes.

Computed, not data. Domain colouring in matplotlib is also shown in Nicolas P. Rougier,
"Scientific Visualization: Python + Matplotlib" (domain-coloring.py, BSD licence).
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib import font_manager as fm
from matplotlib.colors import LinearSegmentedColormap
from scipy.special import bernoulli, factorial, loggamma

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams.update({"font.size": 12, "pdf.fonttype": 42})
SERIF = ["Source Serif 4 Display", "DejaVu Serif"]
INK = "#0f1b2d"


# ---------------------------------------------------------------- the function
def zeta_right(s, n=60, m=12):
    """Euler-Maclaurin summation; good for Re(s) >= 0 at the heights drawn here."""
    k = np.arange(1, n)
    out = np.zeros_like(s)
    for v in k:
        out += np.exp(-s * np.log(v))
    out += n ** (1 - s) / (s - 1) + 0.5 * n**-s
    B, rising = bernoulli(2 * m), s.copy()  # rising = s (s+1) ... (s+2j-2)
    for j in range(1, m + 1):
        out += B[2 * j] / factorial(2 * j) * rising * n ** (1 - s - 2 * j)
        rising = rising * (s + 2 * j - 1) * (s + 2 * j)
    return out


def zeta(s):
    """Left of Re(s) = 0 the sum loses its digits, so use the functional equation."""
    s = np.asarray(s, complex)
    left = s.real < 0
    r = np.where(left, 1 - s, s)
    z = zeta_right(r)
    # sin(pi s / 2) and gamma(1 - s) are huge and tiny in turn: multiply their logs.
    with np.errstate(over="ignore", invalid="ignore", divide="ignore"):
        chi = np.exp(s * np.log(2) + (s - 1) * np.log(np.pi) + loggamma(1 - s))
        return np.where(left, chi * np.sin(np.pi * s / 2) * z, z)


# The real part runs up the page and the imaginary part runs along it, so that the line
# of zeros becomes a horizon.
WINDOW = dict(t=(-6.5, 52.4), sigma=(-9.7, 15.6))
W = 15.0
H = W * np.ptp(WINDOW["sigma"]) / np.ptp(WINDOW["t"])
px = 300
t = np.linspace(*WINDOW["t"], int(W * px))
sigma = np.linspace(*WINDOW["sigma"], int(H * px))
f = np.vstack([zeta(row + 1j * t) for row in sigma])

# ---------------------------------------------------------------- colour
# Pale where f is positive, dark where it is negative; warm above the real axis of f,
# cold below it. Two hues and one lightness ramp, so grey still
# tells + from -, but not +i from -i.
STOPS = {
    0.00: "#edf3f4", 0.14: "#f6cf73", 0.28: "#e07b1f", 0.40: "#7e2b2b", 0.50: "#131a30",
    0.60: "#16476f", 0.72: "#2b8fa8", 0.86: "#a5d3d6", 1.00: "#edf3f4",
}  # fmt: skip
CYCLE = LinearSegmentedColormap.from_list("dawn", list(STOPS.items()), N=1024)


def paint(f, shade=0.2):
    rgb = CYCLE((np.angle(f) / (2 * np.pi)) % 1)[..., :3]
    with np.errstate(divide="ignore"):
        level = (
            np.log2(np.abs(f)) + 0.5
        )  # half a step, so that no edge falls on |f| = 1
    step = np.where(np.isfinite(level), level % 1, 0)  # 0 to 1 between doublings of |f|
    return rgb * (1 - shade * (1 - step) ** 2)[..., None]


fig = plt.figure(figsize=(W, H))
ax = fig.add_axes((0, 0, 1, 1))
ax.imshow(
    np.clip(paint(f), 0, 1),
    origin="lower",
    extent=(*WINDOW["t"], *WINDOW["sigma"]),
    interpolation="lanczos",
)
ax.set(xlim=WINDOW["t"], ylim=WINDOW["sigma"])
ax.axis("off")

# ---------------------------------------------------------------- zeros and the pole
# Find the zeros on the line, do not type them in: dips of |zeta|, sharpened by Newton.
line = np.linspace(1, WINDOW["t"][1], 20000)
size = np.abs(zeta(0.5 + 1j * line))
low = (size[1:-1] < size[:-2]) & (size[1:-1] < size[2:]) & (size[1:-1] < 0.02)
dips = np.flatnonzero(low) + 1
zeros = 0.5 + 1j * line[dips]
for _ in range(8):
    slope = (zeta(zeros + 1e-5) - zeta(zeros - 1e-5)) / 2e-5
    zeros = zeros - zeta(zeros) / slope
assert np.allclose(zeros.real, 0.5, atol=1e-9)
# The search above looks only on the line. The colours turn once around each zero, so
# the turns around the whole strip 0 < Re(s) < 1 count every zero in it.
u, top = np.linspace(0, 1, 4000), WINDOW["t"][1]
v = 1 + (top - 1) * np.linspace(0, 1, 40000)
loop = np.concatenate([u + 1j, 1 + 1j * v, u[::-1] + 1j * top, 1j * v[::-1]])
turns = np.diff(np.unwrap(np.angle(zeta(loop)))[[0, -1]])[0] / (2 * np.pi)
assert round(turns, 6) == len(zeros)
trivial = np.array([-2, -4, -6, -8])
assert np.all(np.abs(zeta(trivial)) < 1e-9)

for color, lw in [(INK, 2.6), ("white", 1.3)]:  # the dark edge shows in the sky
    ax.plot([0, WINDOW["t"][1]], [0.5, 0.5], color=color, lw=lw, zorder=3)
dot = dict(
    marker="o", mfc="white", mec=INK, mew=1.3, ls="none", zorder=5, clip_on=False
)
ax.plot(zeros.imag, zeros.real, ms=6.5, **dot)
ax.plot(0 * trivial, trivial, ms=6.5, **dot)
ax.plot(0, 1, ms=11, marker="X", mfc=INK, mec="white", mew=1.2, zorder=6)
for z in zeros:
    ax.plot([z.imag] * 2, [0.95, 4.2], color=INK, lw=0.8, zorder=4)
    ax.text(z.imag, 4.45, f"{z.imag:.2f}", ha="center", color=INK, size=12, weight=600)
stem = dict(arrowstyle="-", color=INK, lw=0.8, shrinkA=2, shrinkB=2)
kw = dict(color=INK, weight=600)
ax.annotate("Pole at 1", (0, 1.35), (0, 4.45), ha="center", arrowprops=stem, **kw)
box = dict(boxstyle="round,pad=0.35", fc="#edf3f4", ec="none")
kw |= dict(size=11, ha="right", va="center", linespacing=0.95, bbox=box, zorder=7)
ax.text(-1.2, -5.0, "Zeros at\n−2, −4,\n−6, −8", **kw)

# ---------------------------------------------------------------- words in the sky
WORDS = "zero one two three four five six seven eight nine ten".split()
title = f"The first {WORDS[len(zeros)]} nontrivial zeros sit on one line"
ax.text(-4.7, 12.45, title, family=SERIF, size=36, weight=600, color=INK)
text = (
    "The Riemann zeta function ζ(s). Colour is the direction of its value. At a zero "
    "all colours meet and turn once around the\npoint; at the pole they turn the other "
    "way. The plane is turned: the real part of s runs up, the imaginary part runs to "
    "the right.\nThe white line is Re(s) = ½ and the numbers are heights along it. The "
    "Riemann hypothesis says that all zeros other than\nthose at the negative even "
    "numbers lie on this line. It was posed in 1859 and is still not proved."
)
kw = dict(size=13, color="#33445a", va="top", linespacing=1.08)
ax.text(-4.7, 11.45, text, **kw)
text = (
    "Computed, with the Euler-Maclaurin formula and the functional equation. The turns "
    "of colour around the strip 0 < Re(s) < 1, as far as the picture goes,\nadd up to "
    f"{WORDS[len(zeros)]}: it holds no other zeros. Each step in the shading is a "
    "doubling of |ζ|. In greyscale +i and −i look alike."
)
ax.text(-4.7, 6.95, text, size=9.5, color="#4d5d70", va="top", linespacing=1.1)

# Key: the values themselves, painted by the same function.
key = fig.add_axes((0.866, 0.685, 0.2 * H / W, 0.2))
u = np.linspace(-1.02, 1.02, 500)
w = u + 1j * u[:, None]
disc = np.dstack([np.clip(paint(w * 4), 0, 1), np.clip((1 - np.abs(w)) * 120, 0, 1)])
key.imshow(disc, origin="lower", extent=(-1.02, 1.02) * 2)
key.axis("off")
for x, y, name, ha, va in [
    (1.1, 0, "positive", "left", "center"),
    (-1.1, 0, "negative", "right", "center"),
    (0, 1.08, "+i", "center", "bottom"),
    (0, -1.12, "−i", "center", "top"),
]:
    key.text(x, y, name, ha=ha, va=va, size=11, color=INK)
key.text(0, 1.62, "Direction of ζ", ha="center", size=12, color=INK, weight=600)

fig.savefig(ROOT / "figures/phase-field.png", dpi=150)
fig.savefig(ROOT / "figures/phase-field.pdf", dpi=200)
