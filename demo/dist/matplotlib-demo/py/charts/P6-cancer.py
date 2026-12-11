# P6 template from skills/matplotlib/patterns/P6-decision-boundary.md (block 0),
# run on raw/precomputed/p6/breast_cancer.npz. Lines marked '# demo:' are the only changes.
# Data: derived from public/breast_cancer.csv (KNN k=15) (licence: CC-BY-4.0).
from matplotlib.lines import Line2D

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data (load from NPZ) ---
data = np.load("data.npz", allow_pickle=True)
xx0, xx1 = data["mesh_x0"], data["mesh_x1"]
yy_hat, yy_prob = data["yy_hat"], data["yy_prob"]
X, y = data["X"], data["y"]
class_names = data["class_names"].tolist()

# --- Palette (DIVERGING_COLORBLIND only) ---
redish = "#d73027"
blueish = "#4575b4"
orangeish = "#fc8d59"
colors = [redish, blueish, orangeish]

mesh_points = np.c_[xx0.ravel(), xx1.ravel()]

# --- Dynamic figsize (match data aspect ratio for set_aspect(1)) ---
x_span = X[:, 0].max() - X[:, 0].min()
y_span = X[:, 1].max() - X[:, 1].min()
data_aspect = x_span / y_span if y_span > 0 else 1.0
base = 7
fig_w = base * max(1.0, data_aspect) + 2.0  # extra width for outside legends
fig_h = base * max(1.0, 1.0 / data_aspect)

fig, ax = plt.subplots(figsize=(fig_w, fig_h), dpi=150)

# probability-sized background dots (the pattern's look; not contourf/pcolormesh)
colormap = np.array(colors[:len(class_names)])
ax.scatter(mesh_points[:, 0], mesh_points[:, 1], c=colormap[yy_hat.ravel()],
           alpha=0.3, s=25 * yy_prob.ravel(), linewidths=0)

# contour lines at decision boundaries
ax.contour(xx0, xx1, yy_hat,
           levels=len(class_names) - 1, linewidths=1,
           colors=colors[:len(class_names)])

# true data points
ax.scatter(X[:, 0], X[:, 1], c=colormap[y], s=50,
           zorder=3, linewidths=0.7, edgecolor="k")

ax.set_ylabel("Mean texture", color="dimgrey")  # demo: axis label from catalog
ax.set_xlabel("Mean radius", color="dimgrey")  # demo: axis label from catalog
ax.set_aspect(1)
ax.grid(False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
ax.set_title("KNN Decision Boundary: Breast Mass Diagnosis", fontsize=14, loc="left", pad=7, color="dimgrey", weight="semibold")  # demo: title from catalog

# --- Insight: how many points fall in another class's region (nearest mesh cell) ---
ix = np.abs(xx0[0][None, :] - X[:, [0]]).argmin(axis=1)
iy = np.abs(xx1[:, 0][None, :] - X[:, [1]]).argmin(axis=1)
wrong = yy_hat[iy, ix] != y
ax.scatter(X[wrong, 0], X[wrong, 1], s=110, facecolors="none", edgecolors="dimgrey",
           linewidths=1.2, zorder=4)
ax.text(0.02, 0.02, f"{wrong.sum()} of {len(y)} points (circled) fall in another class's region",
        transform=ax.transAxes, ha="left", va="bottom", fontsize=9.5, color="dimgrey")

# class legend
class_handles = [Line2D([0], [0], marker="o", color="w", markerfacecolor=c,
                        markersize=8, markeredgecolor="k", markeredgewidth=0.7,
                        label=n) for c, n in zip(colors, class_names)]
legend1 = ax.legend(handles=class_handles, loc="center",
                    bbox_to_anchor=(1.05, 0.35), frameon=True, facecolor="white",
                    framealpha=0.8, edgecolor="lightgrey", labelcolor="dimgrey", title="Class")

# probability legend
prob_sizes = [0.4, 0.7, 1.0]
prob_labels = ["Low", "Med", "High"]
prob_handles = [Line2D([0], [0], marker="o", color="w", markerfacecolor="grey",
                       markersize=s * 8, label=l) for s, l in zip(prob_sizes, prob_labels)]
ax.legend(handles=prob_handles, loc="center",
          bbox_to_anchor=(1.05, 0.65), frameon=True, facecolor="white",
          framealpha=0.8, edgecolor="lightgrey", labelcolor="dimgrey", title="Prob")
ax.add_artist(legend1)

sns.despine(left=True, bottom=True)
