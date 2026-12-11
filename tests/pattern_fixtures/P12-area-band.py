"""Fixtures for skills/matplotlib/patterns/P12-area-band.md.

Loaded by tests/test_patterns.py, which calls ``setup(idx, tmp, RAW)`` once per
```python block: write the files the block reads into ``tmp`` (the working
directory during the test) and return a dict of extra globals.
"""

import pandas as pd


def setup(idx, tmp, RAW):
    if idx == 0:
        # Line with band: fmri parietal region, one row per subject and timepoint
        d = pd.read_csv(RAW / "public/fmri.csv")
        d = d[d["region"] == "parietal"]
        d = d.rename(columns={"timepoint": "x", "event": "series", "signal": "value"})
        d[["x", "series", "value"]].to_csv(tmp / "data.csv", index=False)
    else:
        # Stacked area: Iowa net generation by source, 2001-2017
        d = pd.read_csv(RAW / "public/iowa_electricity.csv")
        d["x"] = pd.to_datetime(d["year"]).dt.year
        d = d.rename(columns={"source": "series", "net_generation": "value"})
        d[["x", "series", "value"]].to_csv(tmp / "data.csv", index=False)
    return {}
