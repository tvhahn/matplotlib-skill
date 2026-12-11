# The "before" side: a stacked area with matplotlib defaults.
# Default tab10 colours give every layer equal weight; a legend box stands in for labels.
df = pd.read_csv("data.csv")
wide = df.pivot(index="x", columns="series", values="value")
fig, ax = plt.subplots(figsize=(11, 6), dpi=150)
ax.stackplot(wide.index, wide.T.values, labels=wide.columns)
ax.legend(loc="upper left")
ax.set_title("Iowa Net Electricity Generation by Source")
