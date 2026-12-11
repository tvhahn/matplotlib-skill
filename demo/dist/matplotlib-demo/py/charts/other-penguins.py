# Other template from skills/matplotlib/patterns/other-charts.md (block 1),
# run on raw/public/penguins.csv. Lines marked '# demo:' are the only changes.
# Data: https://github.com/allisonhorst/palmerpenguins (licence: CC-0).
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

df = pd.read_csv("data.csv").rename(columns={"flipper_length_mm": "x", "body_mass_g": "y", "species": "group"}).dropna(subset=["x", "y", "group"])  # demo: column names from catalog
groups = df.groupby("group")["y"].median().sort_values(ascending=False).index
colors = ["#d73027", "#4575b4", "#555555", "#fc8d59", "#91bfdb", "#1f253f"]  # CATEGORICAL
markers = ["o", "s", "^", "D", "v", "P"]

fig, ax = plt.subplots(figsize=(10, 6.5), dpi=150)
for g, c, m in zip(groups, colors, markers):
    d = df[df["group"] == g]
    ax.scatter(d["x"], d["y"], s=40, color=c, marker=m, alpha=0.8,
               edgecolors="white", linewidths=0.5, label=g)

ax.set_xlabel("Flipper length (mm)", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_ylabel("Body mass (g)", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_title("Penguin Body Mass Against Flipper Length", fontsize=14, loc="left", pad=7, color="dimgrey")  # demo: title from catalog
ax.legend(frameon=True, facecolor="white", framealpha=0.8, edgecolor="lightgrey",
          labelcolor="dimgrey", loc="lower right", title=None)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
ax.patch.set_edgecolor("lightgrey")
ax.patch.set_linewidth(0.8)
sns.despine(left=True, bottom=True)
