"""Fixtures for skills/matplotlib/patterns/P10-slope-dumbbell.md.

Block 0 (slope): life expectancy in 1980 and 2020 for the six healthexp
countries, long format ``item, period, value``. 1980, not 1970: Canada has no
1970 value.

Block 1 (dumbbell): gapminder life expectancy in 1952 and 2007 for the twelve
most populous countries in 2007 that have a value in both years, wide format
``item, start, end``. Russia is in the top twelve by population but has no 1952
value, so incomplete rows are dropped before ranking.
"""

import pandas as pd


def setup(idx, tmp, RAW):
    if idx == 0:
        d = pd.read_csv(RAW / "public/healthexp.csv")
        d = d[d["Year"].isin([1980, 2020])].dropna(subset=["Life_Expectancy"])
        d.rename(
            columns={"Country": "item", "Year": "period", "Life_Expectancy": "value"}
        )[["item", "period", "value"]].to_csv(tmp / "data.csv", index=False)
    else:
        g = pd.read_csv(RAW / "public/gapminder.csv")
        w = g[g["year"].isin([1952, 2007])].pivot(
            index="country", columns="year", values="lifeExp"
        )
        w = w.dropna(subset=[1952, 2007])
        pop = g[g["year"] == 2007].set_index("country")["pop"]
        top = pop[pop.index.isin(w.index)].nlargest(12).index
        out = w.loc[top].reset_index()
        out.columns = ["item", "start", "end"]
        out.to_csv(tmp / "data.csv", index=False)
    return {}
