sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

df = pd.read_csv("data.csv").dropna(subset=["x", "y", "group"])
groups = df.groupby("group")["y"].median().sort_values(ascending=False).index
colors = ["#d73027", "#4575b4", "#555555", "#fc8d59", "#91bfdb", "#1f253f"]  # CATEGORICAL
markers = ["o", "s", "^", "D", "v", "P"]

fig, ax = plt.subplots(figsize=(10, 6.5), dpi=150)
for g, c, m in zip(groups, colors, markers):
    d = df[df["group"] == g]
    ax.scatter(d["x"], d["y"], s=40, color=c, marker=m, alpha=0.8,
               edgecolors="white", linewidths=0.5, label=g)

ax.set_xlabel("X (units)", fontsize=12, labelpad=8, color="dimgrey")
ax.set_ylabel("Y (units)", fontsize=12, labelpad=8, color="dimgrey")
ax.set_title("Chart Title", fontsize=14, loc="left", pad=7, color="dimgrey")
ax.legend(frameon=True, facecolor="white", framealpha=0.8, edgecolor="lightgrey",
          labelcolor="dimgrey", loc="lower right", title=None)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
ax.patch.set_edgecolor("lightgrey")
ax.patch.set_linewidth(0.8)
sns.despine(left=True, bottom=True)
