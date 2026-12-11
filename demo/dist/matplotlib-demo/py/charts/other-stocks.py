# Other template from skills/matplotlib/patterns/other-charts.md (block 0),
# run on raw/public/stocks.csv. Lines marked '# demo:' are the only changes.
# Data: https://github.com/vega/vega-datasets (licence: BSD-3).
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

df = pd.read_csv("data.csv").rename(columns={"symbol": "series", "price": "value"}).assign(date=lambda d: pd.to_datetime(d["date"], format="%b %d %Y")).dropna(subset=["date", "value", "series"])  # demo: column names and date format from catalog
series = df.groupby("series")["value"].last().sort_values(ascending=False).index
pal = dict(zip(series, ["#d73027", "#4575b4", "#555555", "#fc8d59", "#91bfdb", "#1f253f"]))  # CATEGORICAL

fig, ax = plt.subplots(figsize=(11, 6), dpi=150)
for name in series:
    s = df[df["series"] == name]
    ax.plot(s["date"], s["value"], color=pal[name], linewidth=2)

# Direct labels at line ends instead of a legend, nudged apart so none collide
ends = df.sort_values("date").groupby("series").tail(1).set_index("series")
min_gap = (df["value"].max() - df["value"].min()) * 0.05
label_y = {}
for name, y in ends["value"].sort_values().items():  # push up from the bottom ...
    label_y[name] = max(y, max(label_y.values(), default=-np.inf) + min_gap)
cap = ax.get_ylim()[1] - min_gap / 2
for name in reversed(list(label_y)):  # ... then down from the top, so none leave the axes
    label_y[name] = cap = min(label_y[name], cap)
    cap -= min_gap
for name, y in label_y.items():
    ax.annotate(name, xy=(ends.loc[name, "date"], y), xytext=(6, 0), textcoords="offset points",
                va="center", fontsize=10, color=pal[name], weight="semibold",
                annotation_clip=False)

ax.set_title("Monthly Share Price of Five Tech Stocks, 2000 to 2010", fontsize=14, loc="left", pad=7, color="dimgrey")  # demo: title from catalog
ax.set_ylabel("Share price (USD)", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.grid(axis="x", visible=False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
