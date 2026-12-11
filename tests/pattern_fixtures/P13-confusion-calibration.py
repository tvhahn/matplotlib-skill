"""Fixtures for skills/matplotlib/patterns/P13-confusion-calibration.md.

Loaded by tests/test_patterns.py, which calls ``setup(idx, tmp, RAW)`` once per
```python block: write the files the block reads into ``tmp`` (the working
directory during the test) and return a dict of extra globals.
"""

import shutil


def setup(idx, tmp, RAW):
    p13 = RAW / "precomputed/p13"
    if idx == 0:
        # Confusion matrix: out-of-fold species predictions (y_true, y_pred)
        shutil.copy(p13 / "penguins_predictions.csv", tmp / "data.csv")
    else:
        # Calibration curve: out-of-fold P(malignant) (y_true 1 = malignant, y_prob)
        shutil.copy(p13 / "breast_cancer_predictions.csv", tmp / "data.csv")
    return {}
