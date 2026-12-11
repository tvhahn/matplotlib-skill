# Plain matplotlib defaults on raw/public/mpg.csv.
# Data: https://github.com/mwaskom/seaborn-data (licence: BSD).
# --- demo: data adapter (from catalog.yaml) ---
df = pd.read_csv("data.csv")
df = df.rename(columns={"horsepower": "x", "mpg": "y"})
df[["x", "y"]].to_csv("data.csv", index=False)

# The "before" side: the same data and figure size, drawn with plain matplotlib
# defaults. Default-blue points, a default-orange fit line, no stated fit.
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

df = pd.read_csv("data.csv").dropna(subset=["x", "y"])
slope, intercept = np.polyfit(df["x"], df["y"], 1)
xs = np.linspace(df["x"].min(), df["x"].max(), 100)
fig, ax = plt.subplots(figsize=(10, 6.5), dpi=150)
ax.scatter(df["x"], df["y"])
ax.plot(xs, slope * xs + intercept, color="C1")
ax.set_title("Fuel Economy Falls as Horsepower Rises")
ax.set_xlabel("horsepower")
ax.set_ylabel("mpg")
