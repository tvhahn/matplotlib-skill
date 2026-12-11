# P10 template from skills/matplotlib/patterns/P10-slope-dumbbell.md (block 0),
# run on raw/public/healthexp.csv. Lines marked '# demo:' are the only changes.
# Data: https://data.oecd.org/ (licence: CC-BY).
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df = df[df["Year"].isin([1980, 2020])].dropna(subset=["Life_Expectancy"])
df = df.rename(columns={"Country": "item", "Year": "period", "Life_Expectancy": "value"})
df[["item", "period", "value"]].to_csv("data.csv", index=False)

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
ax.set_title("Life Expectancy at Birth, 1980 vs 2020", loc="left", fontsize=14, color="dimgrey",  # demo: title from catalog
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
