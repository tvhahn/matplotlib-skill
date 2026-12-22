sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

df = pd.read_csv("data.csv").dropna(subset=["group", "subgroup", "value"])
summary = df.groupby(["group", "subgroup"], as_index=False)["value"].mean()

fig, ax = plt.subplots(figsize=(9, 6), dpi=150)
sns.barplot(data=summary, x="group", y="value", hue="subgroup",
            palette=["#d73027", "#4575b4"], ax=ax, edgecolor="white")
for container in ax.containers:
    ax.bar_label(container, fmt="{:.0%}", padding=3, fontsize=10, color="dimgrey",
                 weight="semibold")

ax.set_title("Chart Title", fontsize=14, loc="left", pad=7, color="dimgrey")
ax.set_xlabel("")
ax.set_ylabel("Value (units)", fontsize=12, labelpad=8, color="dimgrey")
ax.legend(frameon=True, facecolor="white", framealpha=0.8, edgecolor="lightgrey",
          labelcolor="dimgrey", title=None)
ax.set_yticks([])
ax.grid(False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
