sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

df = pd.read_csv("data.csv").dropna(subset=["group", "value"])
stats = df.groupby("group")["value"].agg(["mean", "std", "count"])
stats["half"] = 1.96 * stats["std"] / np.sqrt(stats["count"])  # 95% CI, normal approx.
stats = stats.sort_values("mean")
y = np.arange(len(stats))

fig, ax = plt.subplots(figsize=(9, 0.6 * len(stats) + 1.8), dpi=150)
ax.hlines(y, stats["mean"] - stats["half"], stats["mean"] + stats["half"], color="#4575b4", linewidth=2.5)
ax.scatter(stats["mean"], y, s=70, color="#4575b4", edgecolors="white", linewidths=1, zorder=3)
for yi, (m, h) in enumerate(zip(stats["mean"], stats["half"])):
    ax.annotate(f"{m:,.0f}", xy=(m + h, yi), xytext=(6, 0), textcoords="offset points",
                va="center", fontsize=10, color="dimgrey")

ax.set_yticks(y, stats.index)
ax.set_title("Chart Title", fontsize=14, loc="left", pad=24, color="dimgrey")
ax.annotate(f"Dot = mean; line = 95% confidence interval; n = {stats['count'].min()} to "
            f"{stats['count'].max()} per group", xy=(0, 1), xycoords="axes fraction",
            xytext=(0, 6), textcoords="offset points", fontsize=10, color="dimgrey")
ax.set_xlabel("Value (units)", fontsize=12, labelpad=8, color="dimgrey")
ax.grid(axis="y", visible=False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
