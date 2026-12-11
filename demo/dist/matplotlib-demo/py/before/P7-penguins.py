# Plain matplotlib defaults on raw/precomputed/p7/penguins.csv.
# Data: derived from public/penguins.csv (licence: CC0).
# The "before" side: the same correlation matrix with plain matplotlib defaults.
# No seaborn, no mask, no diverging map centred at zero, no cell values.
corr = pd.read_csv("data.csv", index_col=0)
fig, ax = plt.subplots(figsize=(6.8, 5), dpi=150)
im = ax.imshow(corr.values)
fig.colorbar(im, ax=ax)
ax.set_xticks(range(len(corr.columns)), corr.columns)
ax.set_yticks(range(len(corr.index)), corr.index)
ax.set_title("How Penguin Measurements Correlate")
