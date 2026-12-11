# Step 0 of the P1 ladder: matplotlib's default bar chart, at the template's figure size.
# run on raw/weibull/femto_count_results.csv. Step 6 is the P1 template, unchanged.
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df["loss_func"] = df["loss_func"].str.replace("\n", " ")
df = df.rename(columns={"loss_func": "category", "percent": "value"})[["category", "value"]]

n = len(df)
fig, ax = plt.subplots(figsize=(7, 0.55 * n + 1.6), dpi=150)
ax.barh(df["category"], df["value"])

ax.set_title("Loss Function Usage Across FEMTO Experiments")
