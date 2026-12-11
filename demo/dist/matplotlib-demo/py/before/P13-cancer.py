# Plain matplotlib defaults on raw/precomputed/p13/breast_cancer_predictions.csv.
# Data: derived from public/breast_cancer.csv (Gaussian naive Bayes on mean texture, mean smoothness) (licence: CC-BY-4.0).
# The "before" side: a calibration curve with matplotlib defaults (bins with pandas, no sklearn).
# One default-blue line, a dashed diagonal and a legend in the plot area; no ECE, and no
# histogram to show how few predictions sit in the high-probability bins.
df = pd.read_csv("data.csv")
bins = pd.cut(df["y_prob"], np.linspace(0, 1, 11), include_lowest=True)
cal = df.groupby(bins, observed=True).agg(pred=("y_prob", "mean"), obs=("y_true", "mean"))
fig, ax = plt.subplots(figsize=(6.5, 6), dpi=150)
ax.plot(cal["pred"], cal["obs"], marker="o", label="Naive Bayes")
ax.plot([0, 1], [0, 1], linestyle="--", label="Perfectly calibrated")
ax.legend()
ax.set_xlabel("Mean predicted probability")
ax.set_ylabel("Fraction of positives")
ax.set_title("Breast Cancer: Calibration of P(malignant)")
