"""Fixtures for skills/matplotlib/patterns/other-charts.md.

Loaded by tests/test_patterns.py, which calls ``setup(idx, tmp, RAW)`` once per
```python block: write the files the block reads into ``tmp`` (the working
directory during the test) and return a dict of extra globals.
"""

import pandas as pd


def setup(idx, tmp, RAW):
    if idx == 0:
        d = pd.read_csv(RAW / "public/stocks.csv")
        d["date"] = pd.to_datetime(d["date"], format="%b %d %Y")
        d.rename(columns={"symbol": "series", "price": "value"}).to_csv(
            tmp / "data.csv", index=False
        )
    elif idx == 1:
        d = pd.read_csv(RAW / "public/penguins.csv")
        d.rename(
            columns={
                "flipper_length_mm": "x",
                "body_mass_g": "y",
                "species": "group",
            }
        ).to_csv(tmp / "data.csv", index=False)
    elif idx == 2:
        d = pd.read_csv(RAW / "public/diamonds.csv")
        d.rename(columns={"price": "value"}).to_csv(tmp / "data.csv", index=False)
    else:
        d = pd.read_csv(RAW / "public/tips.csv")
        d.rename(columns={"day": "group", "smoker": "subgroup", "tip": "value"}).to_csv(
            tmp / "data.csv", index=False
        )
    return {}
