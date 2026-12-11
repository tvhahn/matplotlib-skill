"""Fixtures for skills/matplotlib/patterns/P11-stacked-bar.md.

Block 0: Seattle days by weather type per month (2012-2015), long format
``category, segment, value`` with counts; the template turns counts into
shares. Months are written as "Jan".."Dec" in calendar order, which the
template must keep.
"""

import pandas as pd


def setup(idx, tmp, RAW):
    d = pd.read_csv(RAW / "public/seattle_weather.csv", parse_dates=["date"])
    d = d.dropna(subset=["date", "weather"])
    counts = (
        d.groupby([d["date"].dt.month, "weather"]).size().rename("value").reset_index()
    )
    counts["category"] = pd.to_datetime(
        counts["date"].astype(str), format="%m"
    ).dt.strftime("%b")
    counts.rename(columns={"weather": "segment"})[
        ["category", "segment", "value"]
    ].to_csv(tmp / "data.csv", index=False)
    return {}
