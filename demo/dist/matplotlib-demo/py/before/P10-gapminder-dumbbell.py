# Plain matplotlib defaults on raw/public/gapminder.csv.
# Data: https://www.gapminder.org/ (licence: CC-BY-4.0).
# --- demo: data adapter (from catalog.yaml) ---
g = pd.read_csv("data.csv")
w = g[g["year"].isin([1952, 2007])].pivot(index="country", columns="year", values="lifeExp")
w = w.dropna(subset=[1952, 2007])
pop = g[g["year"] == 2007].set_index("country")["pop"]
top = pop[pop.index.isin(w.index)].nlargest(12).index
df = w.loc[top].reset_index()
df.columns = ["item", "start", "end"]
df.to_csv("data.csv", index=False)

# The "before" side: the same data and figure size, drawn with plain matplotlib
# defaults. A grouped horizontal bar of the two years: 24 bars, unsorted.
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

df = pd.read_csv("data.csv")
y = np.arange(len(df))
fig, ax = plt.subplots(figsize=(10, 0.5 * len(df) + 1.8), dpi=150)
ax.barh(y - 0.2, df["start"], height=0.4, label="start")
ax.barh(y + 0.2, df["end"], height=0.4, label="end")
ax.set_yticks(y, df["item"])
ax.set_title("Life Expectancy Gains, 1952 to 2007")
ax.legend()
