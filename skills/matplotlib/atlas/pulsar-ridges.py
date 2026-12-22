# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy"]
# ///
"""Joy plot (occluding line stack): pulses of CP 1919 differ, averages of 40 agree

Use when: you have dozens of repeats of the same short trace, in order, and want
    to show both how much they vary and what they share.
Avoid when: readers must compare heights between rows, or the rows have no
    order. A heatmap is better for the first, small multiples for the second.
Technique: painter's algorithm (each trace is a filled polygon in the ground
    colour, so near lines hide far ones); a y axis in real seconds, with the
    trace height as an offset on top of it; a strip that shows the plotted
    window at true scale inside the whole period.
Adapt: set PERIOD and WINDOW_MS, then tune LIFT until peaks cross three to six
    neighbours. Less looks like a ledger, more looks like noise.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib import font_manager
from matplotlib.patches import Polygon

ROOT = Path(__file__).resolve().parents[3]
for ttf in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    font_manager.fontManager.addfont(ttf)
plt.rcParams.update(
    {
        "font.family": ["Source Sans 3", "DejaVu Sans"],
        "axes.unicode_minus": False,
        "pdf.fonttype": 42,
    }
)

GROUND, LINE = "#0c0d0f", "#f4f1ea"
QUIET, RULE, AVERAGE = "#a3a39f", "#55565a", "#f0b13c"
PERIOD = 1.33730  # seconds per turn (Ostriker 1971)
WINDOW_MS = 107  # width of the plotted window, from the thesis's 20 ms ticks
LIFT = 0.20  # seconds of page height per unit of intensity

# The file runs down the printed page. Time runs up it, so flip to get pulse 1.
pulses = np.loadtxt(ROOT / "data/raw/atlas/pulsar-ridges.csv", delimiter=",")[::-1]
n, samples = pulses.shape
ms = np.linspace(0, WINDOW_MS, samples)
start = np.arange(n) * PERIOD

mean = pulses.mean(axis=0)
first, last = pulses[: n // 2].mean(axis=0), pulses[n // 2 :].mean(axis=0)
# Correlate only where there is a pulse. The flat stretches on both sides agree in
# every trace and would flatter any pair (0.85 instead of 0.63).
on = mean > 0.10 * mean.max()
r_halves = np.corrcoef(first[on], last[on])[0, 1]
r_pairs = np.median(np.corrcoef(pulses[:, on])[np.triu_indices(n, 1)])
peak_ms = ms[pulses.argmax(axis=1)]
print(
    f"{n} pulses, {n * PERIOD:.1f} s; peaks {peak_ms.min():.1f}-{peak_ms.max():.1f} ms"
)
print(
    f"on-pulse {ms[on][0]:.0f} to {ms[on][-1]:.0f} ms: r between halves "
    f"{r_halves:.3f}, median r between two pulses {r_pairs:.3f}"
)

fig = plt.figure(figsize=(8, 11.4), facecolor=GROUND)
L, W = 0.115, 0.80
stack = fig.add_axes([L, 0.285, W, 0.605])
prof = fig.add_axes([L, 0.142, W, 0.092])
turn = fig.add_axes([L, 0.062, W, 0.026])
for ax in (stack, prof, turn):
    ax.set_facecolor("none")
    ax.spines[:].set_visible(False)
    ax.tick_params(length=0, labelsize=9, colors=QUIET, pad=6)

# --- the stack: latest pulse first, so that earlier ones paint over it
for k in range(n - 1, -1, -1):
    y = start[k] + pulses[k] * LIFT
    outline = np.column_stack([ms, y])
    skirt = [[ms[-1], y.min() - 1.2], [ms[0], y.min() - 1.2]]
    z = n - k
    stack.add_patch(
        Polygon(np.vstack([outline, skirt]), fc=GROUND, ec="none", zorder=z)
    )
    stack.plot(ms, y, color=LINE, lw=0.95, zorder=z, solid_joinstyle="round")
stack.set(xlim=(0, WINDOW_MS), ylim=(-1.5, n * PERIOD + 6))
stack.set_yticks([0, 20, 40, 60, 80, 100], ["0 s", "20", "40", "60", "80", "100 s"])
stack.set_xticks([])

# --- the average, on the same time axis
prof.fill_between(ms, mean, 0, color=AVERAGE, alpha=0.20, lw=0)
prof.plot(ms, last, color=LINE, lw=1.4)
prof.plot(ms, first, color=AVERAGE, lw=1.4)
prof.set(xlim=(0, WINDOW_MS), ylim=(-1.5, 25))
prof.set_yticks([])
prof.set_xticks(range(0, 101, 20), ["0 ms", "20", "40", "60", "80", "100 ms"])
prof.axhline(0, color=RULE, lw=0.6, zorder=0)

prof.text(0, 21, "Two averages", color=LINE, fontsize=13, weight="bold", va="center")
prof.text(0, 15.4, f"Pulses 1 to {n // 2}", color=AVERAGE, fontsize=10, va="center")
prof.text(0, 10.6, f"Pulses {n // 2 + 1} to {n}", color=LINE, fontsize=10, va="center")
for y, r, what in (
    (15.4, r_halves, "between these averages"),
    (9.9, r_pairs, "between two single pulses"),
):
    prof.text(
        WINDOW_MS, y, f"{r:.2f}", color=LINE, fontsize=13, weight="bold", ha="right",
        va="center",
    )  # fmt: skip
    prof.text(WINDOW_MS - 6, y, what, color=QUIET, fontsize=10, ha="right", va="center")
prof.text(
    WINDOW_MS, 21, f"Correlation, {ms[on][0]:.0f} to {ms[on][-1]:.0f} ms", color=LINE,
    fontsize=10, ha="right", va="center",
)  # fmt: skip

# --- one whole turn at true scale. The thesis plots only the window, so the rest
# of the turn is a dotted rule: no data there, and none implied.
turn_ms = PERIOD * 1000
span = turn_ms + WINDOW_MS
for x0 in (0, turn_ms):
    turn.plot(x0 + ms, mean, color=AVERAGE, lw=1.3)
turn.plot([WINDOW_MS, turn_ms], [0, 0], color=RULE, lw=1, ls=(0, (1, 2.5)))
turn.text(
    (WINDOW_MS + turn_ms) / 2,
    8,
    f"One turn takes {turn_ms:,.0f} ms. The plot above shows the {WINDOW_MS} ms "
    "around each pulse.",
    color=QUIET,
    fontsize=10,
    ha="center",
    va="bottom",
)
turn.set(xlim=(0, span), ylim=(-2, 25), xticks=[], yticks=[])

# --- words
serif = ["Source Serif 4 Display", "DejaVu Serif"]
fig.text(
    L, 0.942, "Every pulse is different. The average is not.", color=LINE,
    fontsize=25.5, family=serif, weight="semibold", va="baseline",
)  # fmt: skip
fig.text(
    L,
    0.927,
    f"{n} turns in a row of CP 1919, the first pulsar ever found. Each line is "
    "one turn "
    f"of the star,\n{PERIOD:.3f} seconds after the line below it. Arecibo, 318 MHz.",
    color=QUIET,
    fontsize=12,
    va="top",
    linespacing=1.08,
)
fig.text(
    L,
    0.026,
    "Data: Harold D. Craft Jr., PhD thesis, Cornell, 1970, fig. 5.37, digitised by "
    "Borgar Thorsteinsson from Michael Zoellner\u2019s tracing.\n"
    "Time scale read from the 20 ms ticks in the thesis figure.",
    color=QUIET,
    fontsize=7.5,
    va="center",
    linespacing=1.08,
)

(ROOT / "figures").mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(ROOT / f"figures/pulsar-ridges.{ext}", dpi=150, facecolor=GROUND)
