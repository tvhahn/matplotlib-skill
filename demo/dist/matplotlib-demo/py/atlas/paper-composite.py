# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Journal composite at true size: a Weibull term in the loss helps on one of two sets.

Use when: a paper's argument needs the raw signal, the method and the result in one
    double-column figure (Nature: 183 mm wide, 5 to 7 pt type, 8 pt bold panel letters).
Avoid when: the figure is for a slide or a web page: 5 pt type is for paper only.
Technique: a page in millimetres saved without bbox_inches="tight", so that 7 pt is
    7 pt; subplot_mosaic with one letter per panel; one colour per kind of loss in every
    panel, keyed once with black text, as the guide asks.
Adapt: draw the mosaic on paper first (signal, method, result), then fill the panels.

Draft caption: "Fig. 1 | A Weibull term in the loss helps on PRONOSTIA and not on IMS.
a, Vibration spectrum of PRONOSTIA test bearing 1_3, in 20 frequency bins (square-root
colour scale). The record was cut for the PHM 2012 challenge: it ends after 1,802 of the
bearing's 2,375 recordings, about 76% of its life. b, Target and prediction for that
record. The target counts from the start to the end of the record, not to failure; this
holds for all three test bearings and so for every test R2 here. The network is the one
with the highest test R2 of those that pass in d (Weibull-only RMSLE loss; chosen on
test data, so an optimistic example). c, The knowledge that is added: the loss compares
failure probabilities, F(t) = 1 - exp(-(t/eta)^2), at the true and the implied age.
d,e, Share of networks with R2 > 0.2 on the training, validation and test bearings. (The
study also asks for RMSE < 0.35, which excludes no further network.) Each network was
trained once with each of nine losses. Weibull only: 0 of 1,000 on IMS, for all three
losses. Bars, 95% Wilson intervals. f,g, The same test at any R2 threshold, for the MSE
family. n = 878 networks (d,f), 1,000 (e,g)."
Specification: research-figure-guide.nature.com, read December 2026.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm
from matplotlib.colors import PowerNorm

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
installed = {f.name for f in fm.fontManager.ttflist}
# The guide asks for Arial or Helvetica. Liberation Sans has the same widths and is
# the stand-in on Linux: the letter shapes depend on the machine, the layout does not.
CHOICES = ("Arial", "Helvetica", "Liberation Sans", "Source Sans 3")
SANS = [f for f in CHOICES if f in installed]
plt.rcParams.update({
    "font.family": [*SANS, "DejaVu Sans"], "font.size": 6, "axes.labelsize": 6.5,
    "axes.titlesize": 7, "xtick.labelsize": 6, "ytick.labelsize": 6,
    "axes.linewidth": 0.5, "xtick.major.width": 0.5, "ytick.major.width": 0.5,
    "xtick.major.size": 2.2, "ytick.major.size": 2.2, "xtick.major.pad": 2,
    "ytick.major.pad": 2, "axes.labelpad": 2.5, "axes.spines.top": False,
    "axes.spines.right": False, "pdf.fonttype": 42, "mathtext.fontset": "custom",
    "mathtext.it": f"{SANS[0]}:italic", "mathtext.rm": SANS[0],
})  # fmt: skip
MM = 1 / 25.4
STANDARD, COMBINED, ONLY = "#111111", "#D55E00", "#0072B2"  # Wong's palette
THRESHOLD = 0.2
GUIDE = dict(color="#8a949b", lw=0.5, ls=(0, (4, 2)))
SMALL = dict(size=6, va="center")

# ---------------------------------------------------------------- data
raw = np.load(ROOT / "data/raw/atlas/paper-composite.npz")
hours, true, pred = raw["age_days"] * 24, raw["life_true"], raw["life_pred"]
eta, beta = float(raw["eta_days"]) * 24, float(raw["beta"])


def load(name):
    """One row per network that finished training with all nine losses."""
    d = pd.read_csv(ROOT / f"data/raw/weibull/{name}_results_summary_all.csv.gz")
    d = d[d.groupby("date_time_seed").loss_func.transform("nunique") == 9].copy()
    splits = ("train", "val", "test")
    d["r2"] = d[[f"r2_{s}" for s in splits]].min(axis=1)  # the worst of the three
    rmse = d[[f"loss_rmse_{s}" for s in splits]].max(axis=1)
    d["ok"] = (d.r2 > THRESHOLD) & (rmse < 0.35)
    return d


def wilson(k, n, z=1.96):
    """95% interval for a share; behaves at 0%, where the usual formula fails."""
    p, mid = k / n, (k + z**2 / 2) / (n + z**2)
    half = z / (n + z**2) * np.sqrt(n * p * (1 - p) + z**2 / 4)
    return np.maximum(mid - half, 0), mid + half


# ---------------------------------------------------------------- page
fig = plt.figure(figsize=(183 * MM, 121 * MM), facecolor="white")
# Two mosaics, so that the rows can break at different places but share both margins.
edge = dict(left=0.072, right=0.985)
axs = fig.subplot_mosaic(
    "ac;bc",
    width_ratios=[2.25, 1],
    height_ratios=[0.9, 1],
    gridspec_kw=dict(**edge, top=0.955, bottom=0.565, wspace=0.2, hspace=0.13),
)
axs |= fig.subplot_mosaic(
    "defg",
    width_ratios=[1.28, 1.28, 1, 1],
    gridspec_kw=dict(**edge, top=0.405, bottom=0.075, wspace=0.34),
)

# a: the input, as far as the record goes
ax = axs["a"]
im = ax.imshow(
    raw["spectrum"].T.astype(float),
    aspect="auto",
    origin="lower",
    cmap="magma",
    extent=(0, hours[-1], 0, 6.4),
    norm=PowerNorm(0.5, 0, 0.26),
    interpolation="none",
)
ax.set(ylabel="Frequency (kHz)", yticks=[0, 3, 6])
ax.set_title("Vibration of a test bearing over the 5 h recorded")
ax.tick_params(labelbottom=False)
ax.spines[:].set_visible(True)
box = ax.get_position()
cax = fig.add_axes((box.x1 - 0.105, box.y1 + 0.0115, 0.08, 0.0085))
bar = fig.colorbar(im, cax=cax, orientation="horizontal", ticks=[0, 0.25])
bar.outline.set_linewidth(0.4)
cax.tick_params(length=0)
cax.set_xticks([])
for x, s, ha in [(-0.06, "Amplitude (scaled)  0", "right"), (1.06, "0.26", "left")]:
    cax.text(x, 0.4, s, transform=cax.transAxes, ha=ha, **SMALL)

# b: what a network makes of it
ax = axs["b"]
ax.scatter(hours, pred * 100, s=1.2, color="#a9b3ba", lw=0, rasterized=True)
mean = pd.Series(pred * 100).rolling(12).mean()  # 12 samples, 10 s apart
ax.plot(hours, true * 100, color=STANDARD, lw=1)
ax.plot(hours, mean, color=ONLY, lw=0.8)
ax.set(xlim=(0, hours[-1]), xticks=range(6), xlabel="Running time (h)")
ax.set(ylim=(0, 100), yticks=[0, 50, 100], ylabel="Record elapsed (%)")
leader = dict(arrowstyle="-", lw=0.4, shrinkA=1, shrinkB=0)
spot = 2.64, float(mean[np.searchsorted(hours, 2.64)])  # where few dots are in the way
for name, at, to, ha in [
    ("Target", (2.15, 43), (1.85, 70), "center"),
    ("Predicted, 2 min mean", spot, (3.35, 25), "left"),
]:
    ax.annotate(name, at, to, ha=ha, arrowprops=leader, **SMALL)
ax.sharex(axs["a"])
r2_here = 1 - ((true - pred) ** 2).sum() / ((true - true.mean()) ** 2).sum()
r2_all = pd.read_csv(ROOT / "data/raw/weibull/femto_results_filtered.csv").r2_test.max()
text = rf"$R^2$ = {r2_here:.2f} here, {r2_all:.2f} over three test bearings"
ax.text(hours[-1], 6, text, ha="right", **SMALL)

# c: the knowledge in the loss
ax = axs["c"]
F = lambda t: 100 * (1 - np.exp(-((t / eta) ** beta)))  # noqa: E731
t = np.linspace(0, 12, 300)
ax.plot(t, F(t), color=STANDARD, lw=1)
t_true, t_hat = 3.0, 5.6
for x, s in [(t_true, "$t$, true age"), (t_hat, r"$\hat{t}$, implied by prediction")]:
    ax.plot([x, x, 0], [0, F(x), F(x)], **GUIDE)
    ax.plot(x, F(x), "o", ms=3.4, mfc="white", mec=STANDARD, mew=0.8)
    ax.text(x + 0.3, F(x) - 3.5, s, **SMALL)
arrow = dict(arrowstyle="<->,head_width=0.12,head_length=0.2", lw=0.8, color=STANDARD)
ends = (0.45, F(t_true)), (0.45, F(t_hat))
ax.annotate("", *ends, arrowprops=dict(**arrow, shrinkA=0, shrinkB=0))
middle = (F(t_true) + F(t_hat)) / 2 + 7
ax.text(0.75, middle, "The loss\ngrows with\nthis gap", linespacing=1.1, **SMALL)
failures = raw["failure_days_train"] * 24
ax.plot(failures, 0 * failures, "^", ms=4, color=STANDARD, clip_on=False, zorder=5)
ax.text(8.15, 4.5, "Training failures", **SMALL)
text = rf"$\eta$ = {eta:.1f} h, $\beta$ = {beta:.0f}"
ax.text(12, 90, text, ha="right", **SMALL)
ax.set(xlim=(0, 12), xticks=[0, 4, 8, 12], xlabel="Bearing age (h)")
ax.set(ylim=(0, 100), yticks=[0, 50, 100], ylabel="Probability of failure (%)")
ax.set_title("The knowledge: how bearings fail")

# d, e: every network, every loss
FAMILY = ["mse", "rmse", "rmsle"]
KINDS = [
    ("{}", STANDARD, "Standard"),
    ("weibull_{}", COMBINED, "Standard + Weibull"),
    ("weibull_only_{}", ONLY, "Weibull only"),
]
rows = {}
for letter, name in [("d", "femto"), ("e", "ims")]:
    ax, d = axs[letter], load(name)
    rows[name] = d
    n = d.date_time_seed.nunique()
    for i, fam in enumerate(FAMILY):
        for j, (pattern, color, _) in enumerate(KINDS):
            k = d.loc[d.loss_func == pattern.format(fam), "ok"].sum()
            y, (lo, hi) = i + (j - 1) * 0.21, wilson(k, n)
            ax.plot([100 * lo, 100 * hi], [y, y], color=color, lw=1)
            ax.plot(100 * k / n, y, "o", ms=3.4, color=color, mew=0, clip_on=False)
            ax.text(100 * hi + 1.8, y + 0.01, f"{100 * k / n:.0f}", **SMALL)
    ax.set(xlim=(0, 70), xlabel="Networks that pass (%)", ylim=(2.5, -0.5))
    ax.set_yticks(range(3), [f.upper() for f in FAMILY] if letter == "d" else [""] * 3)
    ax.tick_params(axis="y", length=0)
axs["d"].set_title("PRONOSTIA: MSE gains most")
axs["e"].set_title("IMS: no gain; Weibull only fails")

# f, g: does the answer hang on the threshold?
grid = np.linspace(-0.1, 0.5, 241)
for letter, name in [("f", "femto"), ("g", "ims")]:
    ax, d = axs[letter], rows[name]
    for pattern, color, _ in KINDS:
        r2 = d.loc[d.loss_func == pattern.format("mse"), "r2"].to_numpy()
        ax.plot(grid, [100 * (r2 > g).mean() for g in grid], color=color, lw=1.1)
    ax.axvline(THRESHOLD, zorder=0, **GUIDE)
    ax.set(xlim=(0, 0.45), xticks=[0, 0.2, 0.4], ylim=(0, 100), yticks=[0, 50, 100])
    ax.set_xlabel(r"$R^2$ threshold, all three sets")
axs["f"].set(ylabel="Networks above it (%)", title="PRONOSTIA, MSE family")
axs["g"].set_title("IMS, MSE family")
axs["f"].text(THRESHOLD + 0.012, 95, "Cut-off in d, e", **SMALL)
box = dict(fc="white", ec="none", pad=0.8)
axs["g"].text(0.012, 6, "Weibull only: none", bbox=box, **SMALL)

# One key for the lower row, black text beside coloured marks.
x, y = axs["d"].get_position().x0 + 0.004, 0.468
for (_, color, label), dx in zip(KINDS, (0, 0.1, 0.25)):
    line = dict(color=color, lw=1.1, marker="o", ms=3.4, markevery=[0], mew=0)
    fig.add_artist(plt.Line2D([x + dx, x + dx + 0.018], [y, y], **line))
    fig.text(x + dx + 0.023, y, label, size=6.5, va="center")

for letter, ax in axs.items():
    ax.set_title(ax.get_title(), loc="center", pad=4)
    ax.title.set(ha="left", x=0)
    b = ax.get_position()
    off = {"e": 0.022}.get(letter, 0.047) if letter not in "abd" else b.x0 - 0.008
    up = -0.008 if letter == "b" else 0.0135
    fig.text(b.x0 - off, b.y1 + up, letter, size=8, weight="bold")

fig.savefig(ROOT / "figures/paper-composite.png", dpi=300)
fig.savefig(ROOT / "figures/paper-composite.pdf", dpi=450)
