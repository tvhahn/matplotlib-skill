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
