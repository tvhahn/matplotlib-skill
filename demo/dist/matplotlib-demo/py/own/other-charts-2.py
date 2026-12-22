sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

values = pd.read_csv("data.csv")["value"].dropna()
pal = sns.cubehelix_palette(6, rot=-0.25, light=0.7)

fig, ax = plt.subplots(figsize=(10, 5.5), dpi=150)
ax.hist(values, bins="auto", color=pal[3], edgecolor="white", linewidth=0.6)

med = values.median()
ax.axvline(med, color="dimgrey", linestyle="--", linewidth=1)
ax.annotate(f"Median {med:,.1f}", xy=(med, ax.get_ylim()[1] * 0.95), xytext=(6, 0),
            textcoords="offset points", ha="left", va="top", fontsize=10, color="dimgrey")

ax.set_xlabel("Value (units)", fontsize=12, labelpad=8, color="dimgrey")
ax.set_ylabel("Count", fontsize=12, labelpad=8, color="dimgrey")
ax.set_title("Chart Title", fontsize=14, loc="left", pad=7, color="dimgrey")
ax.grid(axis="x", visible=False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
