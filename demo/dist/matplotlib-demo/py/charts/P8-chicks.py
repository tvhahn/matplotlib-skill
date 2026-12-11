# P8 template from skills/matplotlib/patterns/P8-multi-panel.md (block 0),
# run on raw/public/chickweight.csv. Lines marked '# demo:' are the only changes.
# Data: https://vincentarelbundock.github.io/Rdatasets/ (licence: public-domain).
from matplotlib import gridspec

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: drop missing values only in the plotted columns ---
df = pd.read_csv("data.csv").groupby(["diet", "time"], as_index=False)["weight"].mean().rename(columns={"diet": "group", "time": "x", "weight": "y"}).assign(group=lambda d: "Diet " + d["group"].astype(str)).dropna(subset=["group", "x", "y"])  # demo: mean weight per diet and day

# --- Single color for all panels (same metric across groups) ---
line_color = sns.cubehelix_palette(6, rot=-0.25, light=0.7)[5]

# --- Dynamic grid dimensions and figsize ---
n_rows, n_cols = 2, 2  # derive from data: 2x2 for ≤4, 3x2 for 5-6, 3x3 for 7-9  # demo: four diets
grid_figsize = {(2, 2): (10, 8), (3, 2): (14, 9), (3, 3): (14, 12), (2, 3): (14, 8)}
fig_w, fig_h = grid_figsize.get((n_rows, n_cols), (14, 9))
hspace_map = {2: 0.30, 3: 0.35}

fig = plt.figure(figsize=(fig_w, fig_h), dpi=150)
gs = gridspec.GridSpec(n_rows, n_cols)
gs.update(wspace=0.08, hspace=hspace_map.get(n_rows, 0.35),
          left=0.08, right=0.99, top=0.89, bottom=0.07)
axes_list = [plt.subplot(gs[i, j]) for i in range(n_rows) for j in range(n_cols)]
fig.suptitle("Average Chick Weight by Diet, First 21 Days", fontsize=15, x=0.08, y=0.995, ha="left",  # demo: title from catalog
             color="dimgrey", weight="semibold")

# Shared y-axis: compute global limits BEFORE the loop
y_global_min = df["y"].min()  # demo: shared y range from the data
y_global_max = df["y"].max()  # demo: shared y range from the data
y_pad = (y_global_max - y_global_min) * 0.1

n_panels = n_rows * n_cols
labels = [chr(ord('a') + i) for i in range(n_panels)]
titles = sorted(df["group"].unique())  # demo: one panel per diet

end_values = {}
for i, (ax, label, title) in enumerate(zip(axes_list, labels, titles)):
    row, col = divmod(i, n_cols)
    g = df[df["group"] == title].sort_values("x")
    x_data, y_data = g["x"].values, g["y"].values
    x_last, y_last = x_data[-1], y_data[-1]  # demo: this panel's series

    ax.grid(False)
    ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")

    # --- subplot outline (frames each panel) ---
    ax.patch.set_edgecolor("lightgrey")
    ax.patch.set_linewidth(0.8)

    # Line + scatter per panel (same color across all panels)
    ax.plot(x_data, y_data, color=line_color, linewidth=2, zorder=3)
    ax.scatter(x_data, y_data, color=line_color, s=40, zorder=4,
               edgecolors="white", linewidths=0.8)

    # Label the end value (the comparison point), nudged up-left to stay inside the panel
    ax.annotate(f"{y_last:,.0f}", xy=(x_last, y_last), xytext=(-4, 6),
                textcoords="offset points", ha="right", va="bottom",
                fontsize=9, color="dimgrey", weight="semibold")
    end_values[title] = y_last

    ax.set_ylim(y_global_min - y_pad, y_global_max + y_pad)
    ax.set_title(r"$\bf{(" + label + r")}$" + f"  {title}", loc="left", fontsize=11, pad=7,
                 color="dimgrey")

    # Axis labels: left column gets y-label, bottom row gets x-label
    if col == 0:
        ax.set_ylabel("Weight (g)", fontsize=9, labelpad=6, color="dimgrey")  # demo: axis label from catalog
    else:
        ax.tick_params(labelleft=False)  # hide redundant y-ticks on right column
    if row == n_rows - 1:
        ax.set_xlabel("Day", fontsize=9, labelpad=6, color="dimgrey")  # demo: axis label from catalog

# --- Cross-panel takeaway as a subtitle under the suptitle (computed from data) ---
best = max(end_values, key=end_values.get)
worst = min(end_values, key=end_values.get)
fig.text(0.08, 0.955, f"{best} ends highest ({end_values[best]:,.0f}), "
         f"{end_values[best] / end_values[worst]:.1f}x {worst}",
         ha="left", va="top", fontsize=10.5, color="dimgrey")

sns.despine(left=True, bottom=True)
