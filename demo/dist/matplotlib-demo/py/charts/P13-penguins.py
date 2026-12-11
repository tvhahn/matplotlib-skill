# P13 template from skills/matplotlib/patterns/P13-confusion-calibration.md (block 0),
# run on raw/precomputed/p13/penguins_predictions.csv. Lines marked '# demo:' are the only changes.
# Data: derived from public/penguins.csv (Gaussian naive Bayes on flipper_length_mm, body_mass_g) (licence: CC0).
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
ax.set_title("Penguin Species: Naive Bayes Confusion Matrix", loc="left", fontsize=14, color="dimgrey", weight="semibold", pad=26)  # demo: title from catalog
ax.annotate(f"Accuracy {acc:.0%} on {cm.values.sum():,} predictions{finding}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")
ax.set_xlabel("Predicted", fontsize=12, labelpad=8, color="dimgrey")
ax.set_ylabel("True", fontsize=12, labelpad=8, color="dimgrey")
ax.set_yticklabels(ax.get_yticklabels(), rotation=0)
ax.grid(False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
