import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

df = pd.read_csv("data/raw/public/taxis.csv")
z = df.groupby("pickup_borough").agg(n=("fare", "size"), tip=("tip", "mean"), dist=("distance", "mean"))
fig = plt.figure(figsize=(7, 5))
ax = fig.add_subplot(121, projection="3d")
cols = plt.cm.jet(np.linspace(0, 1, len(z)))
ax.bar3d(range(len(z)), np.zeros(len(z)), np.zeros(len(z)), 0.8, 0.8, z.n, color=cols)
ax.set_xticks(range(len(z)))
ax.set_xticklabels(z.index, rotation=90)
ax.set_title("TAXI DATA!!!")
ax2 = fig.add_subplot(122)
ax2.plot(z.index, z.tip, "r-o", label="tip")
ax3 = ax2.twinx()
ax3.plot(z.index, z.dist, "g--s", label="dist")
ax2.legend(loc="center")
ax3.legend(loc="center")
plt.xticks(rotation=45)
plt.savefig("figures/bad_chart.png")
