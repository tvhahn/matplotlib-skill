# P1 template from skills/matplotlib/patterns/P1-horizontal-bar.md (block 0),
# run on raw/public/titanic.csv. Lines marked '# demo:' are the only changes.
# Data: https://github.com/mwaskom/seaborn-data (licence: BSD).
# --- demo: data adapter (from catalog.yaml) ---
d = pd.read_csv("data.csv").dropna(subset=["class", "who", "survived"])
df = d.groupby(["class", "who"], as_index=False)["survived"].mean()
df["category"] = df["class"] + " class, " + df["who"]
df["value"] = df["survived"] * 100
df = df[["category", "value"]]

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: nominal categories sorted so the largest is on top ---
df = df.sort_values("value", ascending=False)
order = df["category"].tolist()

# --- Colour: one Blues_d shade; a darker shade marks the item(s) the takeaway is about ---
blues = sns.color_palette("Blues_d", 6)
highlight = {order[0]}
colors = {c: (blues[5] if c in highlight else blues[2]) for c in order}

n = len(df)
fig, ax = plt.subplots(figsize=(7, 0.55 * n + 1.6), dpi=150)
sns.barplot(data=df, x="value", y="category", hue="category", order=order,
            palette=colors, legend=False, ax=ax)

pad = df["value"].max() * 0.015
for p in ax.patches:
    ax.text(p.get_width() + pad, p.get_y() + p.get_height() / 2, f"{p.get_width():.1f}%",
            ha="left", va="center", weight="semibold", size=11, color="dimgrey")

# --- Title + takeaway subtitle (computed from the data) ---
top, last = df.iloc[0], df.iloc[-1]
ax.set_title("Titanic Survival Rate by Class and Passenger", loc="left", fontsize=14, color="dimgrey",  # demo: title from catalog
             weight="semibold", pad=26)
ax.annotate(f'{top["category"]} is {top["value"] / last["value"]:.1f}x {last["category"]}',
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")

ax.set_xlabel("")
ax.set_ylabel("")
ax.set_xticks([])
ax.axvline(x=0, color="lightgrey", linewidth=0.8, zorder=0)
ax.grid(False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey", labelsize=11)
sns.despine(left=True, bottom=True)
