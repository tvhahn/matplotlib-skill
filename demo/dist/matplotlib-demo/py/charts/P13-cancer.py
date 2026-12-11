# P13 template from skills/matplotlib/patterns/P13-confusion-calibration.md (block 1),
# run on raw/precomputed/p13/breast_cancer_predictions.csv. Lines marked '# demo:' are the only changes.
# Data: derived from public/breast_cancer.csv (Gaussian naive Bayes on mean texture, mean smoothness) (licence: CC-BY-4.0).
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
ax.set_title("Breast Cancer: Calibration of P(malignant)", loc="left", fontsize=14, color="dimgrey", weight="semibold", pad=26)  # demo: title from catalog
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
