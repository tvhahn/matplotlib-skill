# P10 template from skills/matplotlib/patterns/P10-slope-dumbbell.md (block 1),
# run on raw/public/gapminder.csv. Lines marked '# demo:' are the only changes.
# Data: https://www.gapminder.org/ (licence: CC-BY-4.0).
# --- demo: data adapter (from catalog.yaml) ---
g = pd.read_csv("data.csv")
w = g[g["year"].isin([1952, 2007])].pivot(index="country", columns="year", values="lifeExp")
w = w.dropna(subset=[1952, 2007])
pop = g[g["year"] == 2007].set_index("country")["pop"]
top = pop[pop.index.isin(w.index)].nlargest(12).index
df = w.loc[top].reset_index()
df.columns = ["item", "start", "end"]
df.to_csv("data.csv", index=False)

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: one row per item, a start and an end value; largest change on top ---
df = pd.read_csv("data.csv").dropna(subset=["item", "start", "end"])
df["change"] = df["end"] - df["start"]
df = df.sort_values("change", ascending=True).reset_index(drop=True)
start_name, end_name = "1952", "2007"  # the two periods, e.g. "1952" and "2007"  # demo: period names from catalog

# --- Colour: hollow grey dot for the start, filled blue dot for the end ---
START, END = "#555555", "#4575b4"
fmt = ".1f" if df[["start", "end"]].abs().max().max() < 100 else ",.0f"

n = len(df)
fig, ax = plt.subplots(figsize=(10, 0.5 * n + 1.8), dpi=150)
ax.hlines(y=df.index, xmin=df[["start", "end"]].min(axis=1), xmax=df[["start", "end"]].max(axis=1),
          color="grey", alpha=0.4, lw=3, zorder=1)
ax.scatter(df["start"], df.index, s=70, facecolors="white", edgecolors=START, linewidths=1.8,
           zorder=3)
ax.scatter(df["end"], df.index, s=70, color=END, edgecolors="white", zorder=4)

# --- Change at the row end (the point of this chart); drop it if the chart is about levels ---
for i, r in df.iterrows():
    ax.annotate(f'{r["change"]:+{fmt}}', xy=(max(r["start"], r["end"]), i), xytext=(9, 0),
                textcoords="offset points", ha="left", va="center", fontsize=10,
                color="dimgrey", weight="medium")

# --- Name the periods once, above the dots of the top row (no legend) ---
top = df.iloc[-1]
left, right = sorted([(top["start"], start_name, START), (top["end"], end_name, END)])
for (x, name, c), ha in ((left, "right"), (right, "left")):
    ax.annotate(name, xy=(x, n - 1), xytext=(0, 9),
                textcoords="offset points", ha=ha, va="bottom", fontsize=10, color=c,
                weight="semibold")

ax.set_yticks(df.index, df["item"])
ax.set_ylim(-0.6, n - 0.2)
ax.set_xlabel("Life expectancy (years)", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_ylabel("")

# --- Title + takeaway subtitle (computed from the data) ---
big, small = df.iloc[-1], df.iloc[0]
ax.set_title("Life Expectancy Gains in the 12 Most Populous Countries, 1952 to 2007", loc="left", fontsize=14, color="dimgrey",  # demo: title from catalog
             weight="semibold", pad=26)
ax.annotate(f'{big["item"]} changed most ({big["change"]:+{fmt}}), {small["item"]} least '
            f'({small["change"]:+{fmt}}); median {df["change"].median():+{fmt}} '
            f"from {start_name} to {end_name}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")

ax.grid(False)
ax.grid(axis="x", alpha=0.7, linewidth=1)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey", labelsize=11)
sns.despine(left=True, bottom=True)
