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
    elif idx == 3:
        d = pd.read_csv(RAW / "public/tips.csv")
        d.rename(columns={"day": "group", "smoker": "subgroup", "tip": "value"}).to_csv(
            tmp / "data.csv", index=False
        )
    elif idx == 4:  # scatter with fit line: horsepower vs mpg
        d = pd.read_csv(RAW / "public/mpg.csv")
        d.rename(columns={"horsepower": "x", "mpg": "y"}).to_csv(
            tmp / "data.csv", index=False
        )
    elif idx == 5:  # dot and interval: body mass by species and sex
        d = pd.read_csv(RAW / "public/penguins.csv").dropna(subset=["sex"])
        d["group"] = d["species"] + " " + d["sex"]
        d.rename(columns={"body_mass_g": "value"})[["group", "value"]].to_csv(
            tmp / "data.csv", index=False
        )
    else:
        raise ValueError(f"no fixture for other-charts block {idx}")
    return {}
