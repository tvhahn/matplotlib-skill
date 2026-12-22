# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Forest plot with a table: the farther from the equator, the better BCG worked.

Use when: several studies, groups or coefficients each have an estimate and an interval,
    and the reader will want the numbers as well as the picture.
Avoid when: there are more than about 30 rows (drop the table), or the estimates are not
    on one scale.
Technique: one page-wide axes in row units holds the table, a second one with the same
    y limits holds the intervals, so text and marks cannot drift apart; rows ordered by
    the moderator and tied to its true scale; the regression drawn behind the rows.
Adapt: give each row estimate, low, high and weight; order the rows by the variable that
    you think explains the spread, not by name or year.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.patches import PathPatch
from matplotlib.path import Path as Curve

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams.update({"font.size": 11, "pdf.fonttype": 42})
SERIF = ["Source Serif 4 Display", "DejaVu Serif"]
INK, SOFT = "#17212b", "#5f6b76"
BAND, FIT = "#dfe8ef", "#7f95a8"
BOLD = dict(color=INK, weight=600, va="center")
QUIET = dict(color=SOFT, va="center")
CLIMATE = LinearSegmentedColormap.from_list(
    "climate", ["#c9551c", "#a0708a", "#1c5d9c"]
)

# ---------------------------------------------------------------- model
d = pd.read_csv(ROOT / "data/raw/atlas/forest.csv")
d["n_v"], d["n_c"] = d.vacc_cases + d.vacc_no_tb, d.ctrl_cases + d.ctrl_no_tb
d["y"] = np.log((d.vacc_cases / d.n_v) / (d.ctrl_cases / d.n_c))  # log risk ratio
d["v"] = 1 / d.vacc_cases - 1 / d.n_v + 1 / d.ctrl_cases - 1 / d.n_c


def reml(y, v, X):
    """Random-effects (meta-)regression. REML fits the variance between trials."""
    tau2 = 0.1
    for _ in range(200):
        W = np.diag(1 / (v + tau2))
        P = W - W @ X @ np.linalg.inv(X.T @ W @ X) @ X.T @ W
        step = (y @ P @ P @ y - np.trace(P)) / np.trace(P @ P)
        tau2 = max(tau2 + step, 0)
        if abs(step) < 1e-10:
            break
    W = np.diag(1 / (v + tau2))
    cov = np.linalg.inv(X.T @ W @ X)
    return cov @ X.T @ W @ y, cov, tau2


y, v, lat = d.y.to_numpy(), d.v.to_numpy(), d.abs_latitude.to_numpy(float)
(mu,), cov_mu, tau2 = reml(y, v, np.ones((len(d), 1)))
b, cov_b, _ = reml(y, v, np.column_stack([np.ones(len(d)), lat]))
d["weight"] = 1 / (v + tau2) / (1 / (v + tau2)).sum()


def expected(latitude):
    """Risk ratio, with its 95% interval, that latitude alone predicts."""
    x = np.column_stack([np.ones(np.size(latitude)), np.atleast_1d(latitude)])
    fit, se = x @ b, np.sqrt(np.einsum("ij,jk,ik->i", x, cov_b, x))
    return np.exp(fit), np.exp(fit - 1.96 * se), np.exp(fit + 1.96 * se)


# ---------------------------------------------------------------- page
d = d.sort_values(["abs_latitude", "year"], ascending=[False, True]).reset_index(
    drop=True
)
n = len(d)
W, H = 12.2, 9.2
YLIM = (n + 1.25, -1.75)  # row units: trials at 0 to 12, the pooled row at 13.3
fig = plt.figure(figsize=(W, H), facecolor="white")
page = fig.add_axes((0, 0.125, 1, 0.73), xlim=(0, W), ylim=YLIM)
page.axis("off")
plot = fig.add_axes(
    (0.56, 0.125, 0.255, 0.73), ylim=YLIM, xscale="log", xlim=(0.068, 2.9)
)
plot.patch.set_alpha(0)

# Left: each trial tied to its place on a true scale of latitude.
X_SCALE, X_NAME = 0.98, 2.0


def y_lat(deg):
    return (60 - deg) / 60 * (n - 1)


page.plot([X_SCALE] * 2, [y_lat(0), y_lat(60)], color=INK, lw=0.8)
for deg, s in [(0, "Equator"), (20, "20°"), (40, "40°"), (60, "60°")]:
    page.plot([X_SCALE - 0.07, X_SCALE], [y_lat(deg)] * 2, color=INK, lw=0.8)
    page.text(X_SCALE - 0.12, y_lat(deg), s, ha="right", size=9.5, **QUIET)
for i, r in d.iterrows():
    color, y0 = CLIMATE(r.abs_latitude / 55), y_lat(r.abs_latitude)
    mid = (X_SCALE + X_NAME) / 2
    path = Curve([(X_SCALE, y0), (mid, y0), (mid, i), (X_NAME - 0.12, i)], [1, 4, 4, 4])
    page.add_patch(PathPatch(path, fc="none", ec=color, lw=1.1, alpha=0.75))
    page.plot(X_SCALE, y0, "o", ms=4.5, color=color)

# Table: numbers right-aligned under one another, words flush left.
COLS = {"vacc_cases": 4.62, "n_v": 5.33, "ctrl_cases": 5.62 + 0.25, "n_c": 6.12 + 0.42}
XR = {"rr": 10.42, "ci": 10.72}
for i, r in d.iterrows():
    author = r.author.replace("et al", "et al.")
    page.text(X_NAME, i, author, va="center", color=INK)
    page.text(X_NAME + 1.95, i, r.year, va="center", ha="right", color=SOFT, size=10)
    for c, x in COLS.items():
        ink = INK if "cases" in c else SOFT
        page.text(x, i, f"{r[c]:,}", va="center", ha="right", color=ink)
    lo, hi = np.exp(r.y - 1.96 * r.v**0.5), np.exp(r.y + 1.96 * r.v**0.5)
    color = CLIMATE(r.abs_latitude / 55)
    plot.plot([lo, hi], [i, i], color=color, lw=1.6, solid_capstyle="butt", zorder=3)
    if hi > plot.get_xlim()[1]:  # an interval that leaves the page says so
        plot.plot(plot.get_xlim()[1], i, ">", ms=6, color=color, clip_on=False, mew=0)
    square = dict(marker="s", s=900 * r.weight, color=color, ec="white", lw=0.8)
    plot.scatter(np.exp(r.y), i, zorder=4, **square)
    page.text(XR["rr"], i, f"{np.exp(r.y):.2f}", ha="right", **BOLD)
    page.text(XR["ci"], i, f"{lo:.2f} to {hi:.2f}", **QUIET)

# The pooled estimate: a diamond as wide as its interval.
yp, half = n + 0.35, 0.3
reach = 1.96 * cov_mu[0, 0] ** 0.5
rr, lo, hi = np.exp([mu, mu - reach, mu + reach])
plot.fill([lo, rr, hi, rr], [yp, yp - half, yp, yp + half], color=INK, zorder=4)
page.text(X_NAME, yp, "All trials, random effects", **BOLD)
page.text(XR["rr"], yp, f"{rr:.2f}", ha="right", **BOLD)
page.text(XR["ci"], yp, f"{lo:.2f} to {hi:.2f}", **BOLD)

# Behind the rows: what latitude alone predicts, in row units.
rows = np.linspace(0, n - 1, 200)
fit, low, high = expected(np.interp(rows, np.arange(n), d.abs_latitude))
plot.fill_betweenx(rows, low, high, color=BAND, lw=0, zorder=0)
plot.plot(fit, rows, color=FIT, lw=1.2, zorder=1)
plot.axvline(1, color=INK, lw=0.9, ymin=0.02, ymax=0.905, zorder=2)

ticks = [0.1, 0.25, 0.5, 1, 2]
plot.set_xticks(ticks, [f"{t:g}" for t in ticks])
plot.minorticks_off()
plot.set_yticks([])
plot.spines[["left", "right", "top"]].set_visible(False)
plot.spines["bottom"].set(color=INK, lw=0.8)
plot.tick_params(color=INK, labelcolor=INK, length=4)
plot.set_xlabel("Risk ratio, log scale", color=SOFT, size=10, labelpad=2)

# Header and the three rules of a printed table.
x0, x1 = 0.36, W - 0.36
page.plot([x0, x1], [-1.72] * 2, color=INK, lw=1.6)
page.plot([x0, x1], [-0.62] * 2, color=INK, lw=0.7)
page.plot([x0, x1], [n - 0.4] * 2, color=INK, lw=0.7)
head = dict(size=10, **QUIET)
page.text(x0, -0.98, "Latitude", **head)
page.text(X_NAME, -0.98, "Trial", **head)
for a, z, s in [
    ("vacc_cases", "n_v", "Vaccinated"),
    ("ctrl_cases", "n_c", "Not vaccinated"),
]:
    page.text(COLS[z], -1.38, s, ha="right", size=10, **BOLD)
    page.text(COLS[a], -0.98, "TB", ha="right", **head)
    page.text(COLS[z], -0.98, "People", ha="right", **head)
plot.text(0.94, -0.98, "Vaccine better", ha="right", size=10, **BOLD)
plot.text(1.07, -0.98, "Worse", size=10, **BOLD)
# The band is named in the header, as a column is, not among the trials.
key = 0.071, 0.083, 0.098
plot.fill_betweenx([-1.52, -1.2], key[0], key[2], color=BAND, lw=0)
plot.plot([key[1]] * 2, [-1.52, -1.2], color=FIT, lw=1.2)
plot.text(0.107, -1.38, "Expected from latitude alone", **head)
page.text(XR["rr"], -0.98, "Risk ratio", ha="right", **head)
page.text(XR["ci"], -0.98, "95% interval", **head)

near, far = expected(13)[0][0], expected(55)[0][0]
title = "The farther from the equator, the better BCG worked"
fig.text(0.03, 0.935, title, family=SERIF, size=30, weight=600, color=INK)
subtitle = (
    "Tuberculosis in 13 trials of the BCG vaccine, ordered by distance from the "
    "equator. At 13° the trials point to a cut in risk of "
    f"{1 - near:.0%}; at 55°, {1 - far:.0%}."
)
fig.text(0.03, 0.887, subtitle, size=12.5, color=SOFT)
source = (
    "Lines are 95% intervals. Squares are sized by weight. Pale band: the 95% interval "
    "of the expected risk ratio (random-effects meta-regression, REML). Latitude "
    "stands in for whatever\ndiffers between places; the trials do not show that it is "
    "the cause. Data: Colditz and others, JAMA 1994, as dat.bcg in R package metadat."
)
fig.text(0.03, 0.022, source, size=9, color=SOFT, linespacing=1.05)

for ext in ("png", "pdf"):
    fig.savefig(ROOT / f"figures/forest.{ext}", dpi=150)
