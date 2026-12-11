# P3 template from skills/matplotlib/patterns/P3-time-series.md (block 0),
# run on raw/precomputed/p3/global_temp.csv. Lines marked '# demo:' are the only changes.
# Data: derived from public/global_temp.csv (licence: public-domain).
from matplotlib.lines import Line2D
from matplotlib.patches import Patch

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data ---
df = pd.read_csv("data.csv").dropna(subset=["year", "value"])
rolling_df = df.dropna(subset=["rolling"])
pal = sns.cubehelix_palette(6, rot=-0.25, light=0.7)

# Reference: 0 for anomaly/deviation data, the mean for all-positive data
reference = 0 if (df["value"] < 0).any() else df["value"].mean()
ref_label = "zero" if reference == 0 else f"mean ({reference:,.1f})"

fig, ax = plt.subplots(figsize=(12, 6), dpi=150)
bar_colors = ["#d73027" if v >= reference else "#4575b4" for v in df["value"]]
ax.bar(df["year"], df["value"], color=bar_colors, alpha=0.55, width=0.9, zorder=2)
ax.plot(rolling_df["year"], rolling_df["rolling"], color=pal[5], linewidth=2.5, zorder=4)
ax.axhline(y=reference, color="lightgrey", linewidth=0.8, zorder=1)

# --- Annotate the record at the data ---
rec = df.loc[df["value"].idxmax()]
ax.annotate(f'Record: {rec["value"]:+.2f} ({int(rec["year"])})',
            xy=(rec["year"], rec["value"]), xytext=(-12, 8), textcoords="offset points",
            ha="right", va="bottom", fontsize=10, color="dimgrey",
            arrowprops=dict(arrowstyle="-", color="dimgrey", lw=0.8))

ax.set_xlabel("Year", fontsize=12, labelpad=8, color="dimgrey")
ax.set_ylabel("Anomaly vs. 1951-1980 average (°C)", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_title("Global Surface Temperature Anomaly, 1880 to 2025", fontsize=14, loc="left", pad=7, color="dimgrey", weight="semibold")  # demo: title from catalog

legend_handles = [
    Patch(facecolor="#d73027", alpha=0.55, label=f"Above {ref_label}"),
    Patch(facecolor="#4575b4", alpha=0.55, label=f"Below {ref_label}"),
    Line2D([0], [0], color=pal[5], linewidth=2.5, label="10-year rolling mean"),
]
ax.legend(handles=legend_handles, loc="upper left", fontsize=10, frameon=True,
          facecolor="white", framealpha=0.8, edgecolor="lightgrey", labelcolor="dimgrey")

ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
ax.grid(False)
sns.despine(left=True, bottom=True)
