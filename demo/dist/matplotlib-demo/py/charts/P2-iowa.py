# P2 template from skills/matplotlib/patterns/P2-vertical-bar.md (block 0),
# run on raw/public/iowa_electricity.csv. Lines marked '# demo:' are the only changes.
# Data: https://www.eia.gov/ (licence: public-domain).
# --- demo: data adapter (from catalog.yaml) ---
raw = pd.read_csv("data.csv").rename(columns={"source": "category", "net_generation": "value"})

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: aggregate in pandas; natural order if one exists, else sort by value ---
df = raw.dropna(subset=["category", "value"]).groupby("category", as_index=False)["value"].mean()
natural_order = pd.api.types.is_numeric_dtype(df["category"])
df = df.sort_values("category" if natural_order else "value", ascending=natural_order)
order = df["category"].tolist()
n = len(df)

# --- Palette: ≤4 bars DIVERGING_COLORBLIND; ≥5 rocket with the near-white end trimmed ---
pal = ["#d73027", "#fc8d59", "#fee090", "#4575b4"][:n] if n <= 4 else sns.color_palette("rocket", n + 2)[:n]
if natural_order and n >= 5:
    pal = [sns.color_palette("rocket", 6)[2]] * n  # one colour: x position already encodes order

fmt = ".2f" if df["value"].max() < 10 else ".1f" if df["value"].max() < 100 else ",.0f"
fig, ax = plt.subplots(figsize=(max(6, 4 + n * 0.9), 6), dpi=150)
sns.barplot(data=df, x="category", y="value", hue="category", order=order,
            palette=pal, legend=False, ax=ax)
for container in ax.containers:
    ax.bar_label(container, fmt=f"{{:{fmt}}}", padding=3, weight="semibold",
                 size=12, color="dimgrey")

# --- Title + takeaway subtitle (computed from the data) ---
hi, lo = df.loc[df["value"].idxmax()], df.loc[df["value"].idxmin()]
ax.set_title("Iowa Net Electricity Generation per Year by Source, 2001 to 2017 (GWh)", loc="left", fontsize=14, color="dimgrey",  # demo: title from catalog
             weight="semibold", pad=26)
ax.annotate(f'{hi["category"]} averages {hi["value"] / lo["value"]:.1f}x {lo["category"]}',
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")

ax.set_xlabel("Source", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_ylabel("")
ax.set_yticks([])
ax.grid(False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey", labelsize=12)
sns.despine(left=True, bottom=True)
