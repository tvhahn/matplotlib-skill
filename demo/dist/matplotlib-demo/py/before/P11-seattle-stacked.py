# Plain matplotlib defaults on raw/public/seattle_weather.csv.
# Data: https://github.com/vega/vega-datasets (licence: BSD-3).
# --- demo: data adapter (from catalog.yaml) ---
d = pd.read_csv("data.csv", parse_dates=["date"]).dropna(subset=["date", "weather"])
df = d.groupby([d["date"].dt.month, "weather"]).size().rename("value").reset_index()
df["category"] = pd.to_datetime(df["date"].astype(str), format="%m").dt.strftime("%b")
df = df.rename(columns={"weather": "segment"})[["category", "segment", "value"]]
df.to_csv("data.csv", index=False)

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
