# P4 template from skills/matplotlib/patterns/P4-violin-strip.md (block 0),
# run on raw/public/penguins.csv. Lines marked '# demo:' are the only changes.
# Data: https://github.com/allisonhorst/palmerpenguins (licence: CC-0).
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data ---
df = pd.read_csv("data.csv").rename(columns={"body_mass_g": "value", "species": "category"}).dropna(subset=["value", "category"])  # demo: column names from catalog
medians = df.groupby("category")["value"].median().sort_values(ascending=False)
order = medians.index.tolist()  # one explicit order shared by every layer
n_cats = len(order)

fig, ax = plt.subplots(figsize=(11, max(4.5, 1.3 * n_cats + 1.8)), dpi=150)
sns.violinplot(data=df, x="value", y="category", order=order, orient="h",
               density_norm="width", inner=None, cut=0, linewidth=1.8,
               color="white", saturation=1, width=0.8, zorder=0, ax=ax)
sns.stripplot(data=df, x="value", y="category", order=order, orient="h",
              size=5, jitter=0.18, color="black", alpha=0.15, linewidth=0,
              zorder=3, ax=ax)

# --- Median markers + labels, positioned by the shared order ---
for i, cat in enumerate(order):
    med = medians[cat]
    ax.plot(med, i, marker="|", color="#d73027", markersize=22, markeredgewidth=2.5, zorder=5)
    ax.annotate(f"{med:,.0f}", xy=(med, i), xytext=(0, 14), textcoords="offset points",
                ha="center", va="bottom", fontsize=10, color="dimgrey", weight="semibold")

# --- Title + takeaway subtitle ---
gap = medians.iloc[0] - medians.iloc[-1]
ax.set_title("Penguin Body Mass by Species", loc="left", fontsize=14, color="dimgrey",  # demo: title from catalog
             weight="semibold", pad=26)
ax.annotate(f"{order[0]} median is {gap:,.0f} g above {order[-1]}",  # demo: unit from catalog
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")

ax.set_xlabel("Body mass (g)", fontsize=12, labelpad=10, color="dimgrey")  # demo: axis label from catalog
ax.set_ylabel("")
ax.grid(axis="y", visible=False)
ax.grid(axis="x", alpha=0.7, linewidth=1)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey", labelsize=11)
sns.despine(left=True, bottom=True)
