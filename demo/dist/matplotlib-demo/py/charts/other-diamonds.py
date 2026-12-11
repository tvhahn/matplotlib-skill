# Other template from skills/matplotlib/patterns/other-charts.md (block 2),
# run on raw/public/diamonds.csv. Lines marked '# demo:' are the only changes.
# Data: https://github.com/mwaskom/seaborn-data (licence: BSD).
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

values = pd.read_csv("data.csv")["price"].dropna()  # demo: column name from catalog
pal = sns.cubehelix_palette(6, rot=-0.25, light=0.7)

fig, ax = plt.subplots(figsize=(10, 5.5), dpi=150)
ax.hist(values, bins="auto", color=pal[3], edgecolor="white", linewidth=0.6)

med = values.median()
ax.axvline(med, color="dimgrey", linestyle="--", linewidth=1)
ax.annotate(f"Median {med:,.1f}", xy=(med, ax.get_ylim()[1] * 0.95), xytext=(6, 0),
            textcoords="offset points", ha="left", va="top", fontsize=10, color="dimgrey")

ax.set_xlabel("Price (USD)", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_ylabel("Count", fontsize=12, labelpad=8, color="dimgrey")
ax.set_title("Distribution of Diamond Prices, 2,000 Stones", fontsize=14, loc="left", pad=7, color="dimgrey")  # demo: title from catalog
ax.grid(axis="x", visible=False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
