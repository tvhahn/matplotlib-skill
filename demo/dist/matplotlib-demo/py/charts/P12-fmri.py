# P12 template from skills/matplotlib/patterns/P12-area-band.md (block 0),
# run on raw/public/fmri.csv. Lines marked '# demo:' are the only changes.
# Data: https://github.com/mwaskom/seaborn-data (licence: BSD).
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df = df[df["region"] == "parietal"]
df = df.rename(columns={"timepoint": "x", "event": "series", "signal": "value"})
df[["x", "series", "value"]].to_csv("data.csv", index=False)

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
ax.set_title("Parietal BOLD Signal After Stimulus and Cue", loc="left", fontsize=14, color="dimgrey", weight="semibold", pad=26)  # demo: title from catalog
ax.annotate(f"{order[0]} peaks at {top.max():.3g} (x = {top.idxmax():g}); "
            f"bands = 95% CI of the mean across {n_txt} {n_label}",
            xy=(0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points",
            ha="left", va="bottom", fontsize=10.5, color="dimgrey")
ax.set_xlabel("Timepoint (s)", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_ylabel("Mean signal", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_xlim(st["x"].min(), st["x"].max())
ax.grid(axis="x", visible=False)
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
ax.patch.set_edgecolor("lightgrey")
ax.patch.set_linewidth(0.8)
sns.despine(left=True, bottom=True)
