# P7 template from skills/matplotlib/patterns/P7-heatmap.md (block 0),
# run on raw/precomputed/p7/diamonds.csv. Lines marked '# demo:' are the only changes.
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

SIZES = {"x": "length_mm", "y": "width_mm", "z": "depth_mm", "depth": "depth_pct"}; corr = pd.read_csv("data.csv", index_col=0).rename(index=SIZES, columns=SIZES)  # demo: x, y and z are the stone's size in mm ("related to x" named nothing)
# Lower triangle without the diagonal: drop the first row and last column, mask the rest
tri = corr.iloc[1:, :-1]
mask = np.triu(np.ones_like(tri, dtype=bool), k=1)
n = tri.shape[0]

fig, ax = plt.subplots(figsize=(max(6, 1.2 * n + 2), max(5, n + 1)), dpi=150)
sns.heatmap(tri, mask=mask, annot=True, fmt=".2f", cmap="RdBu_r", vmin=-1, vmax=1, center=0,
            square=True, linewidths=0.5, linecolor="white", ax=ax,
            annot_kws={"size": max(7, 13 - n), "weight": "medium"},
            cbar_kws={"shrink": 0.75, "label": "Pearson r"})

# Colorbar text follows the dimgrey rule
cbar = ax.collections[0].colorbar
cbar.ax.tick_params(length=0, labelcolor="dimgrey")
cbar.ax.yaxis.label.set_color("dimgrey")
cbar.outline.set_visible(False)

# --- Title + takeaway subtitle: the strongest relationship with the variable that matters ---
target = corr.columns[0]  # or the variable the user asked about
partner = corr[target].drop(target).abs().idxmax()
ax.set_title("How Diamond Attributes Correlate", loc="left", fontsize=14, color="dimgrey",  # demo: title from catalog
             weight="semibold", pad=26)
ax.annotate(f"{target} is most strongly related to {partner} (r = {corr.loc[target, partner]:.2f})",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")

ax.set_xticklabels(ax.get_xticklabels(), rotation=30, ha="right")
ax.grid(False)  # whitegrid lines would show through masked cells
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
