# P11 template from skills/matplotlib/patterns/P11-stacked-bar.md (block 0),
# run on raw/public/seattle_weather.csv. Lines marked '# demo:' are the only changes.
# Data: https://github.com/vega/vega-datasets (licence: BSD-3).
# --- demo: data adapter (from catalog.yaml) ---
d = pd.read_csv("data.csv", parse_dates=["date"]).dropna(subset=["date", "weather"])
df = d.groupby([d["date"].dt.month, "weather"]).size().rename("value").reset_index()
df["category"] = pd.to_datetime(df["date"].astype(str), format="%m").dt.strftime("%b")
df = df.rename(columns={"weather": "segment"})[["category", "segment", "value"]]
df.to_csv("data.csv", index=False)

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: long format (category, segment, value); shares per category, file order kept ---
df = pd.read_csv("data.csv").dropna(subset=["category", "segment", "value"])
wide = df.pivot_table(index="category", columns="segment", values="value",
                      aggfunc="sum", fill_value=0, sort=False)
shares = wide.div(wide.sum(axis=1), axis=0)  # 100% stacked; for volume see Guidance

# --- Stack order: the focus segment on the baseline, then the rest by average share ---
focus = shares.mean().idxmax()  # or name the segment the takeaway is about: focus = "sun"
rest = shares.drop(columns=focus).mean().sort_values(ascending=False).index.tolist()
stack = [focus] + rest

# --- Colour: accent for the focus segment, a grey ramp (dark to light) for the rest ---
ACCENT = "#4575b4"
greys = sns.color_palette("Greys_r", len(rest) + 3)[2:-1]
colors = dict(zip(stack, sns.color_palette([ACCENT] + greys)))  # RGB tuples

n = len(shares)
x = np.arange(n)
fig, ax = plt.subplots(figsize=(max(7, 0.6 * n + 3), 6), dpi=150)
bottom = np.zeros(n)
for seg in stack:
    ax.bar(x, shares[seg], bottom=bottom, width=0.75, color=colors[seg], edgecolor="white",
           linewidth=1)
    bottom += shares[seg].values
ax.set_ylim(0, 1)
ax.set_xlim(-0.6, n - 0.4)

# --- In-segment labels: white text, only on dark fills tall enough to hold it ---
FS = 9
fig.canvas.draw()
px_per_unit = ax.get_window_extent().height / (ax.get_ylim()[1] - ax.get_ylim()[0])
min_h = 1.6 * FS / 72 * fig.dpi / px_per_unit  # 1.6 line heights, in data units
bottom = np.zeros(n)
for seg in stack:
    vals = shares[seg].values
    dark = np.dot(colors[seg], [0.2126, 0.7152, 0.0722]) < 0.55
    for xi, b, v in zip(x, bottom, vals):
        if dark and v >= min_h:
            ax.text(xi, b + v / 2, f"{v:.0%}", ha="center", va="center", fontsize=FS,
                    color="white", weight="semibold")
    bottom += vals

# --- Segment names beside the last bar, in stack order, dodged apart (no legend) ---
last = shares.iloc[-1][stack]
mids = (last.cumsum() - last / 2).to_numpy(dtype=float, copy=True)
step = 1.3 * FS / 72 * fig.dpi / px_per_unit
for k in range(1, len(mids)):
    mids[k] = max(mids[k], mids[k - 1] + step)
mids -= max(0, mids[-1] - (1 - step / 2))
for seg, y in zip(stack, mids):
    ax.annotate(seg, xy=(n - 1 + 0.375, y), xytext=(8, 0), textcoords="offset points",
                ha="left", va="center", fontsize=10.5,
                color=ACCENT if seg == focus else "dimgrey",
                weight="semibold" if seg == focus else "normal")

ax.set_xticks(x, shares.index)
ax.set_yticks([])
ax.set_xlabel("")
ax.set_ylabel("")

# --- Title + takeaway subtitle (computed from the data) ---
lo, hi = shares[focus].idxmin(), shares[focus].idxmax()
ax.set_title("Seattle Days by Weather Type, 2012 to 2015", loc="left", fontsize=14, color="dimgrey",  # demo: title from catalog
             weight="semibold", pad=26)
ax.annotate(f"{str(focus).capitalize()} is {shares.loc[hi, focus]:.0%} of the total in {hi} "
            f"and {shares.loc[lo, focus]:.0%} in {lo}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")

ax.grid(False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey", labelsize=11)
sns.despine(left=True, bottom=True)
