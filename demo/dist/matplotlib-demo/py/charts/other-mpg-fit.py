# Other template from skills/matplotlib/patterns/other-charts.md (block 4),
# run on raw/public/mpg.csv. Lines marked '# demo:' are the only changes.
# Data: https://github.com/mwaskom/seaborn-data (licence: BSD).
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df = df.rename(columns={"horsepower": "x", "mpg": "y"})
df[["x", "y"]].to_csv("data.csv", index=False)

sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")

df = pd.read_csv("data.csv").dropna(subset=["x", "y"])
slope, intercept = np.polyfit(df["x"], df["y"], 1)
resid = df["y"] - (slope * df["x"] + intercept)
r2 = 1 - (resid**2).sum() / ((df["y"] - df["y"].mean()) ** 2).sum()

fig, ax = plt.subplots(figsize=(10, 6.5), dpi=150)
ax.scatter(df["x"], df["y"], s=30, color="#bdbdbd", alpha=0.8, edgecolors="white", linewidths=0.5)
xs = np.linspace(df["x"].min(), df["x"].max(), 100)
ax.plot(xs, slope * xs + intercept, color="#4575b4", linewidth=2.5)
ax.text(0.97, 0.95, f"Least-squares fit\nslope {slope:,.3g} mpg per hp\n$R^2$ = {r2:.2f}, n = {len(df):,}",  # demo: unit from catalog
        transform=ax.transAxes, va="top", ha="right", fontsize=10, color="dimgrey")

ax.set_title("Fuel Economy Falls as Horsepower Rises", fontsize=14, loc="left", pad=7, color="dimgrey")  # demo: title from catalog
ax.set_xlabel("Horsepower", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.set_ylabel("Fuel economy (mpg)", fontsize=12, labelpad=8, color="dimgrey")  # demo: axis label from catalog
ax.tick_params(axis="both", which="both", length=0, labelcolor="dimgrey")
ax.patch.set_edgecolor("lightgrey")
ax.patch.set_linewidth(0.8)
sns.despine(left=True, bottom=True)
