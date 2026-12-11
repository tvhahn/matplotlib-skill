# The "before" side: the same data and figure size, drawn with plain matplotlib
# defaults. pandas stacked bars of the shares, tab10 colours, legend over the bars,
# rotated month labels, alphabetical months, no share labels.
import matplotlib.pyplot as plt
import pandas as pd

df = pd.read_csv("data.csv")
wide = df.pivot(index="category", columns="segment", values="value").fillna(0)
shares = wide.div(wide.sum(axis=1), axis=0)
fig, ax = plt.subplots(figsize=(10.2, 6), dpi=150)
shares.plot(kind="bar", stacked=True, ax=ax)
ax.set_title("Seattle Days by Weather Type, 2012 to 2015")
