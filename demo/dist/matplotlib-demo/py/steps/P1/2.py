# Step 2 of the P1 ladder: sorted, largest on top.
# run on raw/weibull/femto_count_results.csv. Step 6 is the P1 template, unchanged.
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df["loss_func"] = df["loss_func"].str.replace("\n", " ")
df = df.rename(columns={"loss_func": "category", "percent": "value"})[["category", "value"]]

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: nominal categories sorted so the largest is on top ---
df = df.sort_values("value", ascending=False)
order = df["category"].tolist()

n = len(df)
fig, ax = plt.subplots(figsize=(7, 0.55 * n + 1.6), dpi=150)
sns.barplot(data=df, x="value", y="category", order=order, ax=ax)

ax.set_title("Loss Function Usage Across FEMTO Experiments")

ax.set_xlabel("")
ax.set_ylabel("")
