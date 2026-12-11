# P12 template from skills/matplotlib/patterns/P12-area-band.md (block 1),
# run on raw/public/iowa_electricity.csv. Lines marked '# demo:' are the only changes.
# Data: https://www.eia.gov/ (licence: public-domain).
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df["x"] = pd.to_datetime(df["year"]).dt.year
df = df.rename(columns={"source": "series", "net_generation": "value"})
df[["x", "series", "value"]].to_csv("data.csv", index=False)

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: long format, one value per series and x; largest series at the bottom ---
df = pd.read_csv("data.csv").dropna(subset=["x", "series", "value"])
if not pd.api.types.is_numeric_dtype(df["x"]):
    df["x"] = pd.to_datetime(df["x"])
wide = df.pivot_table(index="x", columns="series", values="value", aggfunc="sum").fillna(0)
wide = wide[wide.mean().sort_values(ascending=False).index]
share = wide.div(wide.sum(axis=1), axis=0)
change = share.iloc[-1] - share.iloc[0]
focus = change.abs().idxmax()  # the layer whose share moved most carries the accent
greys = iter(["#969696", "#bdbdbd", "#d9d9d9", "#737373", "#e0e0e0"])
colors = {c: "#4575b4" if c == focus else next(greys) for c in wide.columns}

fig, ax = plt.subplots(figsize=(11, 6), dpi=150)
ax.stackplot(wide.index, wide.T.values, colors=[colors[c] for c in wide.columns],
             edgecolor="white", linewidth=0.8)

# Direct labels at the right edge: layer name and its final share, nudged apart
mid = wide.cumsum(axis=1).iloc[-1] - wide.iloc[-1] / 2
y_top = wide.sum(axis=1).max() * 1.05
min_gap = y_top * 0.045
label_y = {}
for name, y in mid.sort_values().items():  # push up from the bottom ...
    label_y[name] = max(y, max(label_y.values(), default=-np.inf) + min_gap)
cap = y_top
for name in reversed(list(label_y)):  # ... then down from the top, so none leave the axes
    label_y[name] = cap = min(label_y[name], cap)
    cap -= min_gap
for name, y in label_y.items():
    ax.annotate(f"{name} {share[name].iloc[-1]:.0%}", xy=(wide.index[-1], y), xytext=(8, 0),
                textcoords="offset points", va="center", fontsize=10.5, weight="semibold",
                color=colors[name] if name == focus else "dimgrey", annotation_clip=False)

# --- Title + subtitle: how the focus layer's share changed ---
def fmt_x(v):
    return f"{v:%b %Y}" if hasattr(v, "strftime") else f"{v:g}"

verb = "grew" if change[focus] > 0 else "fell"
ax.set_title("Iowa Net Electricity Generation by Source, 2001 to 2017", loc="left", fontsize=14, color="dimgrey", weight="semibold", pad=26)  # demo: title from catalog
ax.annotate(f"{focus} {verb} from {share[focus].iloc[0]:.1%} to {share[focus].iloc[-1]:.1%} "
            f"of the total between {fmt_x(wide.index[0])} and {fmt_x(wide.index[-1])}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")
ax.set_ylabel("Net generation (GWh)", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_xlim(wide.index[0], wide.index[-1])
ax.set_ylim(0, y_top)
ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:,.0f}"))
ax.grid(axis="x", visible=False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
