# Change Between Two Points: Slope Chart and Dumbbell

**Use for:** the same items measured at two points — before/after, first year/last year, model A/model B. Slope chart for eight items or fewer, dumbbell for more. Min/avg/max ranges are P5, not this.

## Contents
- Slope chart (≤ 8 items)
- Dumbbell (more than 8 items)

## Slope chart (≤ 8 items)

```python
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: one row per item and period; exactly two periods ---
df = pd.read_csv("data.csv").dropna(subset=["item", "period", "value"])
wide = df.pivot(index="item", columns="period", values="value").dropna()
p0, p1 = sorted(wide.columns)
wide["change"] = wide[p1] - wide[p0]

# --- Colour: grey for every line, ACCENT_RED for the item the takeaway is about ---
ACCENT_RED, GREY = "#bd0c0c", "#bdbdbd"
highlight = wide["change"].idxmin()  # or name the item: highlight = "USA"

fig, ax = plt.subplots(figsize=(7, 6), dpi=150)
for item, r in wide.iterrows():
    hot = item == highlight
    ax.plot([0, 1], [r[p0], r[p1]], color=ACCENT_RED if hot else GREY,
            lw=2.5 if hot else 1.5, marker="o", ms=6, zorder=3 if hot else 2)

# --- End labels: name and value, dodged so close values never overlap ---
lo, hi = wide[[p0, p1]].min().min(), wide[[p0, p1]].max().max()
ax.set_ylim(lo - 0.06 * (hi - lo), hi + 0.12 * (hi - lo))
fig.canvas.draw()
FS = 10  # label font size; the dodge step is 1.25 line heights, in data units
units_per_px = (ax.get_ylim()[1] - ax.get_ylim()[0]) / ax.get_window_extent().height
step = 1.25 * FS / 72 * fig.dpi * units_per_px


def dodge(ys):
    """Push sorted label positions apart by at least `step`, keep them centred."""
    order = np.argsort(ys.values)
    pos = ys.values[order].astype(float)
    for k in range(1, len(pos)):
        pos[k] = max(pos[k], pos[k - 1] + step)
    pos -= (pos - ys.values[order]).mean()
    out = np.empty_like(pos)
    out[order] = pos
    return out


fmt = ".1f" if hi < 100 else ",.0f"
for col, x, ha, sign in ((p0, 0, "right", -1), (p1, 1, "left", 1)):
    for (item, r), y in zip(wide.iterrows(), dodge(wide[col])):
        hot = item == highlight
        text = f"{item}  {r[col]:{fmt}}" if x == 0 else f"{r[col]:{fmt}}  {item}"
        ax.annotate(text, xy=(x, r[col]), xytext=(x + sign * 0.05, y), textcoords="data",
                    ha=ha, va="center", fontsize=FS, color=ACCENT_RED if hot else "dimgrey",
                    weight="semibold" if hot else "normal")
    ax.text(x, ax.get_ylim()[1], str(col), ha="center", va="top", fontsize=12,
            color="dimgrey", weight="semibold")

# --- Title + takeaway subtitle (computed from the data) ---
h, rest = wide.loc[highlight], wide.drop(index=highlight)["change"]
ax.set_title("Chart Title", loc="left", fontsize=14, color="dimgrey",
             weight="semibold", pad=26)
ax.annotate(f"{highlight}: {h['change']:+{fmt}} from {p0} to {p1}; "
            f"the other {len(rest)} changed by {rest.min():+{fmt}} to {rest.max():+{fmt}}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")

ax.set_xlim(-0.05, 1.05)
ax.set_xticks([])
ax.set_yticks([])
ax.grid(False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
sns.despine(left=True, bottom=True)
```

Apply style-reference invariants.

**Signature:**
- Exactly two x positions with the period names above them; no y axis, no x ticks, no grid.
- Name and value labelled at both ends, with a computed vertical dodge (`step` from the font size and axes height) so close values never overlap.
- One or two lines in `ACCENT_RED` (or `#4575b4`), every other line `#bdbdbd` grey; the highlighted labels take the line colour.
- The subtitle states the change that matters, computed from the data.

**Guidance:**
- Highlight the item the takeaway is about: the user's own item, the outlier, the one that fell while the rest rose. The template picks the smallest change; set `highlight` by name when the story is elsewhere, and keep the subtitle about that item.
- Two highlights at most; with a second, use `#4575b4` for it and name both in the subtitle.
- Use the same y scale for both ends (one axis); never give each period its own axis.
- Add units to the value labels when the title does not make them obvious (`f"{v:.1f} yrs"`, `f"\${v:,.0f}"`).
- More than eight items, or many crossing lines: switch to the dumbbell below. Labels that still collide after dodging mean the figure is too short: raise the height.

## Dumbbell (more than 8 items)

```python
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: one row per item, a start and an end value; largest change on top ---
df = pd.read_csv("data.csv").dropna(subset=["item", "start", "end"])
df["change"] = df["end"] - df["start"]
df = df.sort_values("change", ascending=True).reset_index(drop=True)
start_name, end_name = "Start", "End"  # the two periods, e.g. "1952" and "2007"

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
ax.set_xlabel("Value (units)", fontsize=12, labelpad=8, color="dimgrey")
ax.set_ylabel("")

# --- Title + takeaway subtitle (computed from the data) ---
big, small = df.iloc[-1], df.iloc[0]
ax.set_title("Chart Title", loc="left", fontsize=14, color="dimgrey",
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
```

Apply style-reference invariants.

**Signature:**
- One row per item: two dots joined by a grey range line, rows sorted by the change (or by the later value).
- The periods differ by colour and fill: hollow `#555555` dot for the start, filled `#4575b4` dot for the end, named once in a direct label above the top row.
- No legend.
- The change printed at the row end only when change is the point of the chart.

**Guidance:**
- Set `start_name, end_name` to the period names ("1952", "2007"; "Before", "After"); they label the top row and the subtitle.
- Sort by change when the question is "who improved most"; sort by the later value when it is "where do they stand now" and drop the change labels.
- If some items fell, the signed change labels show it; consider `ACCENT_RED` for the end dots of falling rows and say so in the subtitle.
- Height ≈ `0.5 × n + 1.8` in. Put units in the x label.
