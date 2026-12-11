# Plain matplotlib defaults on raw/precomputed/p3/global_temp.csv.
# Data: derived from public/global_temp.csv (licence: public-domain).
# The "before" side: the same data and figure size, drawn with plain matplotlib
# defaults. No seaborn, no theme, no colour logic, no annotation.
df = pd.read_csv("data.csv")
fig, ax = plt.subplots(figsize=(12, 6), dpi=150)
ax.bar(df["year"], df["value"])
ax.plot(df["year"], df["rolling"], color="tab:orange")
ax.set_title("Global Surface Temperature Anomaly, 1880 to 2025")
ax.set_ylabel("Anomaly (°C)")
