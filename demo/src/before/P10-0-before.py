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
