# Plain matplotlib defaults on raw/public/fmri.csv.
# Data: https://github.com/mwaskom/seaborn-data (licence: BSD).
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df = df[df["region"] == "parietal"]
df = df.rename(columns={"timepoint": "x", "event": "series", "signal": "value"})
df[["x", "series", "value"]].to_csv("data.csv", index=False)

# The "before" side: a mean-with-band line chart with library defaults.
# sns.lineplot draws a 95% bootstrap band, but nothing on the chart says what the band
# is or how many subjects it covers; the legend is titled by the column name.
df = pd.read_csv("data.csv")
fig, ax = plt.subplots(figsize=(11, 6), dpi=150)
sns.lineplot(data=df, x="x", y="value", hue="series", ax=ax, seed=0)  # fixed seed: same band every build
ax.set_title("Parietal BOLD Signal After Stimulus and Cue")
