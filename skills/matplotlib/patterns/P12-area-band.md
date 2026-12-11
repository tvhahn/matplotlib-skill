# Area and Uncertainty Band

**Use for:** a line with a confidence or min–max band (mean across subjects, learning curves across seeds, forecasts with an interval); stacked area for the composition of a total over continuous time.

## Contents
- Line with band (`fill_between`)
- Stacked area (`stackplot`)

## Line with band

```python
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: one row per observation (subject, seed, run) at each x ---
df = pd.read_csv("data.csv").dropna(subset=["x", "series", "value"])
df["series"] = df["series"].astype(str)
n_label = "subjects"  # what one row is: subjects, seeds, runs
# Mean and 95% interval of the mean: mean ± 1.96 × standard error (normal approximation)
st = df.groupby(["series", "x"])["value"].agg(["mean", "sem", "count"]).reset_index()
st = st[st["count"] >= 2]
st["lo"], st["hi"] = st["mean"] - 1.96 * st["sem"], st["mean"] + 1.96 * st["sem"]
order = st.groupby("series")["mean"].max().sort_values(ascending=False).index
colors = dict(zip(order, ["#d73027", "#4575b4", "#555555", "#fc8d59", "#91bfdb", "#1f253f"]))  # CATEGORICAL
styles = dict(zip(order, ["-", "-", "-", "--", "--", ":"]))  # line style from the 4th series on

fig, ax = plt.subplots(figsize=(11, 6), dpi=150)
for name in order:
    s = st[st["series"] == name].sort_values("x")
    ax.fill_between(s["x"], s["lo"], s["hi"], color=colors[name], alpha=0.18, linewidth=0)
    ax.plot(s["x"], s["mean"], color=colors[name], linestyle=styles[name], linewidth=2)

# Direct labels at line ends, nudged apart so none collide
ends = st.sort_values("x").groupby("series").tail(1).set_index("series")
min_gap = (st["hi"].max() - st["lo"].min()) * 0.05
label_y = {}
for name, y in ends["mean"].sort_values().items():
    label_y[name] = max(y, max(label_y.values(), default=-np.inf) + min_gap)
for name, y in label_y.items():
    ax.annotate(name, xy=(ends.loc[name, "x"], y), xytext=(8, 0), textcoords="offset points",
                va="center", fontsize=10.5, color=colors[name], weight="semibold",
                annotation_clip=False)

# --- Title + subtitle: the finding, then what the band is ---
top = st[st["series"] == order[0]].set_index("x")["mean"]
lo_n, hi_n = st["count"].min(), st["count"].max()
n_txt = f"{lo_n}" if lo_n == hi_n else f"{lo_n}–{hi_n}"
ax.set_title("Chart Title", loc="left", fontsize=14, color="dimgrey", weight="semibold", pad=26)
ax.annotate(f"{order[0]} peaks at {top.max():.3g} (x = {top.idxmax():g}); "
            f"bands = 95% CI of the mean across {n_txt} {n_label}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")
ax.set_xlabel("X (units)", fontsize=12, labelpad=8, color="dimgrey")
ax.set_ylabel("Value (units)", fontsize=12, labelpad=8, color="dimgrey")
ax.set_xlim(st["x"].min(), st["x"].max())
ax.grid(axis="x", visible=False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
ax.patch.set_edgecolor("lightgrey")
ax.patch.set_linewidth(0.8)
sns.despine(left=True, bottom=True)
```

Apply style-reference invariants.

**Signature:**
- The band is its line's colour at low alpha (`0.15`–`0.25`) with `linewidth=0`: no edge lines.
- The subtitle (or a direct label) says what the band is and over how many observations: "95% CI of the mean across 14 subjects", "min–max across 5 seeds".
- Direct labels at the line ends, no legend, for four or fewer series.
- Lightgrey panel frame.

**Guidance:**
- The template computes the interval from raw rows with pandas (no scipy). If the file already holds `lower`/`upper` columns, plot those and say where they came from. For a min–max or ±1 SD band, swap the `lo`/`hi` lines and change the subtitle to match.
- With unequal counts per x (drop-outs), the subtitle gives the range of n; x points with fewer than two rows have no interval and are dropped.
- More than four overlapping bands turn to mud: lower alpha to ~0.12, show bands only for the one or two series that matter, or use P8 small multiples.
- Learning curves: x is the epoch or training size, the band is across seeds or folds. Forecasts: draw the history as a line without a band and the forecast with its interval, and mark the forecast start with `ax.axvline(..., color="lightgrey")`.
- Swap the peak phrase for the finding the user asked about (where two bands separate, the final gap).

## Stacked area

```python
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
ax.set_title("Chart Title", loc="left", fontsize=14, color="dimgrey", weight="semibold", pad=26)
ax.annotate(f"{focus} {verb} from {share[focus].iloc[0]:.1%} to {share[focus].iloc[-1]:.1%} "
            f"of the total between {fmt_x(wide.index[0])} and {fmt_x(wide.index[-1])}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")
ax.set_ylabel("Value (units)", fontsize=12, labelpad=8, color="dimgrey")
ax.set_xlim(wide.index[0], wide.index[-1])
ax.set_ylim(0, y_top)
ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:,.0f}"))
ax.grid(axis="x", visible=False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
```

Apply style-reference invariants.

**Signature:**
- The largest series at the bottom (or the most stable one, when the question is about the others).
- Thin white lines between layers (`edgecolor="white"`).
- Layer names as direct labels at the right edge (or inside wide layers), no legend.
- y axis starts at zero.

**Guidance:**
- The layer the chart is about carries the accent (`#4575b4` or `ACCENT_RED`); the rest are greys. The template picks the layer whose share moved most; set `focus` by name when the user names one. The pick compares the first and last x only: with noisy or seasonal data (monthly weather, daily traffic) compare period averages instead, or aggregate to years first.
- A stacked area needs three or more x points per series and no negative values. With a categorical x (teams, products), use P11 stacked bars. For shares rather than volumes, plot `share` instead of `wide` and set `ax.set_ylim(0, 1)` with a percent formatter.
- At most five layers; fold the rest into "Other" before pivoting. Very thin layers keep their right-edge label; the nudge moves it clear of its neighbours.
- Dates: the template parses a text `x` column with `pd.to_datetime`; the subtitle prints them as `%b %Y`; write annual data as integer years (or use `%Y`) so it reads "between 2001 and 2017".
- Leave the x axis unlabelled when it is plainly years or dates.
