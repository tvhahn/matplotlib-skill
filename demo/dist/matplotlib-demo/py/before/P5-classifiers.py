# Plain matplotlib defaults on raw/precomputed/p5/best_results.csv.
# Data: derived from beautiful-plots/best_results.csv (licence: author).
# The "before" side: the same data and figure size, drawn with plain matplotlib
# defaults. No seaborn, no sorting, no range lines, no labels on the points.
df = pd.read_csv("data.csv")
fig, ax = plt.subplots(figsize=(10, 0.85 * len(df) + 1.8), dpi=150)
for col in ("min", "avg", "max"):
    ax.scatter(df[col], df["name"], label=col)
ax.set_title("AUC by Classifier: Min, Average and Max")
ax.set_xlabel("AUC")
ax.legend()
