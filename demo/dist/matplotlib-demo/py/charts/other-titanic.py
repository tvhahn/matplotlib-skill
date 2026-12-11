# Other template from skills/matplotlib/patterns/other-charts.md (block 3),
# run on raw/public/titanic.csv. Lines marked '# demo:' are the only changes.
# Data: https://github.com/mwaskom/seaborn-data (licence: BSD).
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

df = pd.read_csv("data.csv").rename(columns={"class": "group", "sex": "subgroup", "survived": "value"}).dropna(subset=["group", "subgroup", "value"])  # demo: column names from catalog
summary = df.groupby(["group", "subgroup"], as_index=False)["value"].mean()

fig, ax = plt.subplots(figsize=(9, 6), dpi=150)
sns.barplot(data=summary, x="group", y="value", hue="subgroup",
            palette=["#d73027", "#4575b4"], ax=ax, edgecolor="white")
for container in ax.containers:
    ax.bar_label(container, fmt="{:.0%}", padding=3, fontsize=10, color="dimgrey",
                 weight="semibold")

ax.set_title("Titanic Survival Rate by Class and Sex", fontsize=14, loc="left", pad=7, color="dimgrey")  # demo: title from catalog
ax.set_xlabel("")
ax.set_ylabel("Survived", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.legend(frameon=True, facecolor="white", framealpha=0.8, edgecolor="lightgrey",
          labelcolor="dimgrey", title=None)
ax.set_yticks([])
ax.grid(False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
