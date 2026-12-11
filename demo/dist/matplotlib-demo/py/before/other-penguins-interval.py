# Plain matplotlib defaults on raw/public/penguins.csv.
# Data: https://github.com/allisonhorst/palmerpenguins (licence: CC-0).
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv").dropna(subset=["sex", "body_mass_g"])
df["group"] = df["species"] + " " + df["sex"]
df = df.rename(columns={"body_mass_g": "value"})
df[["group", "value"]].to_csv("data.csv", index=False)

# The "before" side: the same data and figure size, drawn with plain matplotlib
# defaults. The usual "bar chart with error bars": unsorted bars from zero, black caps.
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

df = pd.read_csv("data.csv").dropna(subset=["group", "value"])
stats = df.groupby("group")["value"].agg(["mean", "std", "count"])
ci = 1.96 * stats["std"] / np.sqrt(stats["count"])
fig, ax = plt.subplots(figsize=(9, 0.6 * len(stats) + 1.8), dpi=150)
ax.bar(stats.index, stats["mean"], yerr=ci, capsize=4)
ax.set_title("Penguin Body Mass by Species and Sex")
ax.set_ylabel("body_mass_g")
ax.tick_params(axis="x", rotation=30)
