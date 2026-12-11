# Plain matplotlib defaults on raw/weibull/femto_count_results.csv.
# Data: weibull-knowledge-informed-ml (Tim's PhD research) (licence: author).
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df["loss_func"] = df["loss_func"].str.replace("\n", " ")
df = df.rename(columns={"loss_func": "category", "percent": "value"})[["category", "value"]]

# The "before" side: the same data and figure size, drawn with plain matplotlib
# defaults. No seaborn, no theme, no sorting, no labels beyond a title and axis label.
n = len(df)
fig, ax = plt.subplots(figsize=(7, 0.55 * n + 1.6), dpi=150)
ax.barh(df["category"], df["value"])
ax.set_title("Loss Function Usage Across FEMTO Experiments")
ax.set_xlabel("Percent")
