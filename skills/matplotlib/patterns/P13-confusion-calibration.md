# Confusion Matrix and Calibration Curve

**Use for:** confusion matrices of a classifier's predictions; calibration (reliability) curves of predicted probabilities. For PR/ROC curves use P9; for correlation or pivot heatmaps use P7.

## Contents
- Confusion matrix
- Calibration curve

## Confusion matrix

```python
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: one row per prediction; rows of the matrix are true classes ---
df = pd.read_csv("data.csv").dropna(subset=["y_true", "y_pred"])
labels = sorted(set(df["y_true"]) | set(df["y_pred"]))  # or the classes' natural order
cm = pd.crosstab(df["y_true"], df["y_pred"]).reindex(index=labels, columns=labels, fill_value=0)
rates = cm.div(cm.sum(axis=1).replace(0, np.nan), axis=0).fillna(0)

# Printed percentages: largest-remainder rounding so every row adds up to 100%
pct = rates * 100
shown = np.floor(pct)
for r in labels:
    short = int(round(100 - shown.loc[r].sum())) if cm.loc[r].sum() else 0
    for c in (pct.loc[r] - shown.loc[r]).sort_values(ascending=False).index[:short]:
        shown.loc[r, c] += 1
annot = cm.astype(str) + "\n" + shown.astype(int).astype(str) + "%"

n = len(labels)
fig, ax = plt.subplots(figsize=(max(6, 1.3 * n + 3), max(5, 1.1 * n + 2.2)), dpi=150)
sns.heatmap(rates, annot=annot, fmt="", vmin=0, vmax=1, square=True, cbar=False,
            cmap=sns.cubehelix_palette(rot=-0.25, light=0.95, as_cmap=True),
            linewidths=2, linecolor="white", annot_kws={"size": 11, "weight": "medium"}, ax=ax)

# --- Title + subtitle: accuracy and the largest confusion, both from the data ---
off = rates.where(~np.eye(n, dtype=bool)).stack()
acc = np.trace(cm.values) / cm.values.sum()
if off.max() > 0:
    t, p = off.idxmax()
    finding = (f"; {shown.loc[t, p]:.0f}% of {t} ({cm.loc[t, p]} of {cm.loc[t].sum()}) "
               f"are predicted as {p}")
else:
    finding = "; no off-diagonal errors"
ax.set_title("Chart Title", loc="left", fontsize=14, color="dimgrey", weight="semibold", pad=26)
ax.annotate(f"Accuracy {acc:.0%} on {cm.values.sum():,} predictions{finding}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")
ax.set_xlabel("Predicted", fontsize=12, labelpad=8, color="dimgrey")
ax.set_ylabel("True", fontsize=12, labelpad=8, color="dimgrey")
ax.set_yticklabels(ax.get_yticklabels(), rotation=0)
ax.grid(False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
```

Apply style-reference invariants.

**Signature:**
- Rows are true classes, columns are predicted classes, labelled "True" and "Predicted".
- Colour is the row-normalised rate (recall per class) on one light-to-dark sequential map with `vmin=0, vmax=1`; each cell prints the count with the rate beneath.
- Square cells, white cell borders, no colour bar (the rates are printed).
- The subtitle names the largest off-diagonal confusion, computed from the data.

**Guidance:**
- Build the matrix with `pd.crosstab`; no sklearn needed. Reindex to the union of true and predicted labels so the matrix stays square when a class is never predicted.
- Normalise by row (what happened to each true class) by default. Normalise by column only when the question is precision ("when the model says X, how often is it X?"), and say so in the subtitle.
- Order classes naturally (severity, ordinal grades) when there is an order; otherwise alphabetical. Put the positive class first in a binary matrix.
- Above ~10 classes, drop the counts and print rates only (`annot` of `shown`), or skip `annot` and add a colour bar; above ~20, show only the most-confused classes.
- Let seaborn pick the text colour for contrast; dark cells get white text.

## Calibration curve

```python
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: true label (1 = positive) and predicted probability of the positive class ---
df = pd.read_csv("data.csv").dropna(subset=["y_true", "y_prob"])
n_bins = 10
edges = np.linspace(0, 1, n_bins + 1)
df["bin"] = np.digitize(df["y_prob"], edges[1:-1])  # equal-width bins; p = 1.0 falls in the last
cal = df.groupby("bin").agg(pred=("y_prob", "mean"), obs=("y_true", "mean"), n=("y_true", "size"))
# Expected calibration error: bin-size-weighted mean |observed rate − mean predicted probability|
ece = float((cal["n"] / cal["n"].sum() * (cal["obs"] - cal["pred"]).abs()).sum())

pal = sns.cubehelix_palette(6, rot=-0.25, light=0.7)
fig, (ax, ax_h) = plt.subplots(2, 1, figsize=(6.5, 8.4), dpi=150, sharex=True,
                               gridspec_kw={"height_ratios": [4, 1], "hspace": 0.08})
ax.plot([0, 1], [0, 1], color="grey", linestyle="--", linewidth=1.2, zorder=1)
ax.annotate("Perfectly calibrated", xy=(0.62, 0.62), xytext=(10, -14), textcoords="offset points",
            ha="left", va="top", fontsize=9.5, color="grey", rotation=0)
ax.plot(cal["pred"], cal["obs"], color=pal[5], linewidth=2, marker="o", markersize=7,
        markeredgecolor="white", zorder=3, clip_on=False)
ax.text(0.03, 0.95, f"ECE = {ece:.3f} ({n_bins} bins)", transform=ax.transAxes,
        va="top", ha="left", fontsize=10, color="dimgrey")

# Histogram of predicted probabilities on the shared x axis
ax_h.hist(df["y_prob"], bins=edges, color="#bdbdbd", edgecolor="white", linewidth=1)

# --- Title + subtitle: the most miscalibrated well-populated bin ---
big = cal[cal["n"] >= max(10, 0.02 * len(df))]
big = cal if big.empty else big
b = (big["obs"] - big["pred"]).abs().idxmax()
side = "too low" if cal.loc[b, "obs"] > cal.loc[b, "pred"] else "too high"
ax.set_title("Chart Title", loc="left", fontsize=14, color="dimgrey", weight="semibold", pad=26)
ax.annotate(f"Scores of {edges[b]:.2f}–{edges[b + 1]:.2f} (mean {cal.loc[b, 'pred']:.2f}) are "
            f"positive {cal.loc[b, 'obs']:.0%} of the time: predicted {side}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")
ax.set_ylabel("Observed fraction positive", fontsize=12, labelpad=8, color="dimgrey")
ax_h.set_xlabel("Mean predicted probability", fontsize=12, labelpad=8, color="dimgrey")
ax_h.set_ylabel("Count", fontsize=11, labelpad=8, color="dimgrey")
ax.set_xlim(0, 1)
ax.set_ylim(0, 1)
ax.grid(False)
ax_h.grid(axis="x", visible=False)
for a in (ax, ax_h):
    a.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
    a.patch.set_edgecolor("lightgrey")
    a.patch.set_linewidth(0.8)
sns.despine(left=True, bottom=True)
```

Apply style-reference invariants.

**Signature:**
- The diagonal "perfectly calibrated" reference in grey, dashed, labelled directly.
- The binned curve with markers; bins and per-bin rates computed with numpy and pandas.
- A short histogram of predicted probabilities under the curve on a shared x axis.
- Panel frames, equal 0–1 axes, and the expected calibration error (ECE) in a metric box.

**Guidance:**
- ECE = Σ (n_b / N) · |observed positive rate_b − mean predicted probability_b| over equal-width bins; empty bins drop out. State the bin count beside it: ECE moves with the binning.
- 10 bins suits a few hundred to a few thousand predictions; use 5 below ~300 and 15–20 above ~5,000. With very skewed scores, use quantile bins (`pd.qcut(df["y_prob"], n_bins, duplicates="drop")`) and say so.
- Above the diagonal the predicted probability is too low (positives happen more often than predicted); below it, too high. The subtitle names the worst bin with enough predictions to trust (at least 10 and 2% of all predictions).
- Several models: one curve each in `CATEGORICAL` with direct labels at the last point, one histogram row per model or a step histogram (`histtype="step"`).
- `y_prob` must be the probability of the positive class (`y_true == 1`). Multi-class: one curve per class, one-vs-rest, or plot the top-class confidence against accuracy.
