# Step 1 of the P1 ladder: the theme every template sets first.
# run on raw/weibull/femto_count_results.csv. Step 6 is the P1 template, unchanged.
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df["loss_func"] = df["loss_func"].str.replace("\n", " ")
df = df.rename(columns={"loss_func": "category", "percent": "value"})[["category", "value"]]

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

n = len(df)
fig, ax = plt.subplots(figsize=(7, 0.55 * n + 1.6), dpi=150)
ax.barh(df["category"], df["value"])

ax.set_title("Loss Function Usage Across FEMTO Experiments")
