# Step 3 of the P1 ladder: one hue, a darker shade on the bar the takeaway is about.
# run on raw/weibull/femto_count_results.csv. Step 6 is the P1 template, unchanged.
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df["loss_func"] = df["loss_func"].str.replace("\n", " ")
df = df.rename(columns={"loss_func": "category", "percent": "value"})[["category", "value"]]

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

# --- Data: nominal categories sorted so the largest is on top ---
df = df.sort_values("value", ascending=False)
order = df["category"].tolist()

# --- Colour: one Blues_d shade; a darker shade marks the item(s) the takeaway is about ---
blues = sns.color_palette("Blues_d", 6)
highlight = {order[0]}
colors = {c: (blues[5] if c in highlight else blues[2]) for c in order}

n = len(df)
fig, ax = plt.subplots(figsize=(7, 0.55 * n + 1.6), dpi=150)
sns.barplot(data=df, x="value", y="category", hue="category", order=order,
            palette=colors, legend=False, ax=ax)

ax.set_title("Loss Function Usage Across FEMTO Experiments")

ax.set_xlabel("")
ax.set_ylabel("")
