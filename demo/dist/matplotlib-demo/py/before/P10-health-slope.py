# Plain matplotlib defaults on raw/public/healthexp.csv.
# Data: https://data.oecd.org/ (licence: CC-BY).
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df = df[df["Year"].isin([1980, 2020])].dropna(subset=["Life_Expectancy"])
df = df.rename(columns={"Country": "item", "Year": "period", "Life_Expectancy": "value"})
df[["item", "period", "value"]].to_csv("data.csv", index=False)

# The "before" side: the same data and figure size, drawn with plain matplotlib
# defaults. One default-coloured line per country, a legend, a full y axis.
import matplotlib.pyplot as plt
import pandas as pd

df = pd.read_csv("data.csv")
fig, ax = plt.subplots(figsize=(7, 6), dpi=150)
for item, g in df.groupby("item"):
    g = g.sort_values("period")
    ax.plot(g["period"].astype(str), g["value"], marker="o", label=item)
ax.set_title("Life Expectancy, 1980 vs 2020")
ax.set_ylabel("value")
ax.legend()
