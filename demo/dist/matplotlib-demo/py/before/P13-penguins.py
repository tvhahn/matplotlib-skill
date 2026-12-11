# Plain matplotlib defaults on raw/precomputed/p13/penguins_predictions.csv.
# Data: derived from public/penguins.csv (Gaussian naive Bayes on flipper_length_mm, body_mass_g) (licence: CC0).
# The "before" side: the confusion matrix as most notebooks draw it.
# Raw counts only on the default rocket map, so the colour tracks class size, not error rate,
# plus a colour bar, and axes named only by the raw column names y_true and y_pred.
df = pd.read_csv("data.csv")
cm = pd.crosstab(df["y_true"], df["y_pred"])
fig, ax = plt.subplots(figsize=(6.5, 5.5), dpi=150)
sns.heatmap(cm, annot=True, fmt="d", ax=ax)
ax.set_title("Penguin Species: Naive Bayes Confusion Matrix")
